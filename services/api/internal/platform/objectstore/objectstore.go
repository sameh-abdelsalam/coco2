// Package objectstore writes files to S3-compatible object storage (Cloudflare R2 for CoCo Orders). It
// signs requests itself with AWS Signature Version 4, so the API needs no SDK and stays a single
// static binary. Only what CoCo Orders needs: put and delete one object.
package objectstore

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"sort"
	"strings"
	"time"
)

// Client talks to one bucket.
type Client struct {
	endpoint  *url.URL // https://<account>.r2.cloudflarestorage.com
	bucket    string
	accessKey string
	secretKey string
	region    string // "auto" for R2
	http      *http.Client
}

// New returns a client for a bucket on an S3-compatible endpoint.
func New(endpoint, bucket, accessKey, secretKey string) (*Client, error) {
	u, err := url.Parse(endpoint)
	if err != nil || u.Scheme != "https" || u.Host == "" || u.User != nil || u.RawQuery != "" || u.Fragment != "" ||
		(u.Path != "" && u.Path != "/") || strings.TrimSpace(bucket) == "" || strings.ContainsAny(bucket, "/\\") ||
		accessKey == "" || secretKey == "" {
		return nil, fmt.Errorf("objectstore: endpoint must be an https address")
	}
	u.Path = ""
	return &Client{endpoint: u, bucket: bucket, accessKey: accessKey, secretKey: secretKey, region: "auto", http: &http.Client{Timeout: 60 * time.Second}}, nil
}

// Put stores body under key, replacing any object with the same key.
func (c *Client) Put(ctx context.Context, key, contentType, cacheControl string, body []byte) error {
	h := http.Header{}
	h.Set("Content-Type", contentType)
	if cacheControl != "" {
		h.Set("Cache-Control", cacheControl)
	}
	return c.do(ctx, http.MethodPut, key, h, body)
}

// Delete removes an object; a missing object is not an error.
func (c *Client) Delete(ctx context.Context, key string) error {
	return c.do(ctx, http.MethodDelete, key, http.Header{}, nil)
}

func (c *Client) do(ctx context.Context, method, key string, h http.Header, body []byte) error {
	if key == "" || strings.HasPrefix(key, "/") || strings.Contains(key, "..") {
		return fmt.Errorf("objectstore: bad key")
	}
	u := *c.endpoint
	u.Path = "/" + c.bucket + "/" + key
	req, err := http.NewRequestWithContext(ctx, method, u.String(), bytes.NewReader(body))
	if err != nil {
		return err
	}
	req.Header = h
	req.ContentLength = int64(len(body))
	sum := sha256.Sum256(body)
	sign(req, hex.EncodeToString(sum[:]), c.accessKey, c.secretKey, c.region, time.Now().UTC())
	res, err := c.http.Do(req)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	if res.StatusCode >= 300 && !(method == http.MethodDelete && res.StatusCode == http.StatusNotFound) {
		msg, _ := io.ReadAll(io.LimitReader(res.Body, 2048))
		return fmt.Errorf("objectstore: %s %s: %d %s", method, key, res.StatusCode, strings.TrimSpace(string(msg)))
	}
	return nil
}

// sign adds the Signature Version 4 headers (x-amz-date, x-amz-content-sha256, Authorization).
// Every header already on the request, plus host, is signed.
func sign(req *http.Request, payloadHash, accessKey, secretKey, region string, now time.Time) {
	amzDate := now.Format("20060102T150405Z")
	day := now.Format("20060102")
	req.Header.Set("X-Amz-Date", amzDate)
	req.Header.Set("X-Amz-Content-Sha256", payloadHash)

	names := []string{"host"}
	values := map[string]string{"host": req.URL.Host}
	for k, v := range req.Header {
		lk := strings.ToLower(k)
		names = append(names, lk)
		values[lk] = strings.Join(strings.Fields(strings.Join(v, ",")), " ")
	}
	sort.Strings(names)
	var canonHeaders strings.Builder
	for _, n := range names {
		canonHeaders.WriteString(n + ":" + strings.TrimSpace(values[n]) + "\n")
	}
	signed := strings.Join(names, ";")

	canonical := strings.Join([]string{
		req.Method,
		escapePath(req.URL.Path),
		req.URL.Query().Encode(),
		canonHeaders.String(),
		signed,
		payloadHash,
	}, "\n")
	scope := day + "/" + region + "/s3/aws4_request"
	hashed := sha256.Sum256([]byte(canonical))
	toSign := "AWS4-HMAC-SHA256\n" + amzDate + "\n" + scope + "\n" + hex.EncodeToString(hashed[:])

	k := hmacSHA256([]byte("AWS4"+secretKey), day)
	k = hmacSHA256(k, region)
	k = hmacSHA256(k, "s3")
	k = hmacSHA256(k, "aws4_request")
	sig := hex.EncodeToString(hmacSHA256(k, toSign))
	req.Header.Set("Authorization", "AWS4-HMAC-SHA256 Credential="+accessKey+"/"+scope+", SignedHeaders="+signed+", Signature="+sig)
}

func hmacSHA256(key []byte, data string) []byte {
	m := hmac.New(sha256.New, key)
	m.Write([]byte(data))
	return m.Sum(nil)
}

// escapePath encodes each path segment the way S3 expects (RFC 3986, "/" kept).
func escapePath(p string) string {
	parts := strings.Split(p, "/")
	for i, s := range parts {
		parts[i] = strings.ReplaceAll(url.PathEscape(s), "+", "%2B")
	}
	return strings.Join(parts, "/")
}
