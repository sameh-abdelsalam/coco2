package objectstore

import (
	"context"
	"net/http"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
)

// The signing matches the worked example in the AWS Signature Version 4 documentation
// ("GET Object" with a Range header), so R2 accepts what we sign.
func TestSignMatchesAWSExample(t *testing.T) {
	req, _ := http.NewRequest(http.MethodGet, "https://examplebucket.s3.amazonaws.com/test.txt", nil)
	req.Header.Set("Range", "bytes=0-9")
	now := time.Date(2013, 5, 24, 0, 0, 0, 0, time.UTC)
	sign(req, "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855", "AKIAIOSFODNN7EXAMPLE", "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY", "us-east-1", now)
	want := "AWS4-HMAC-SHA256 Credential=AKIAIOSFODNN7EXAMPLE/20130524/us-east-1/s3/aws4_request, SignedHeaders=host;range;x-amz-content-sha256;x-amz-date, Signature=f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41"
	if got := req.Header.Get("Authorization"); got != want {
		t.Fatalf("signature\n got %s\nwant %s", got, want)
	}
}

// Writes and deletes a real object when R2 test settings are given (skipped otherwise):
// R2_ENDPOINT, R2_IMAGES_ACCESS_KEY_ID, R2_IMAGES_SECRET_ACCESS_KEY, R2_IMAGES_BUCKET, R2_IMAGES_PUBLIC_URL.
func TestPutAndDeleteOnR2(t *testing.T) {
	endpoint, bucket, public := os.Getenv("R2_ENDPOINT"), os.Getenv("R2_IMAGES_BUCKET"), os.Getenv("R2_IMAGES_PUBLIC_URL")
	if endpoint == "" || bucket == "" || public == "" {
		t.Skip("R2 settings not given")
	}
	c, err := New(endpoint, bucket, os.Getenv("R2_IMAGES_ACCESS_KEY_ID"), os.Getenv("R2_IMAGES_SECRET_ACCESS_KEY"))
	if err != nil {
		t.Fatal(err)
	}
	key := "test/" + uuid.NewString() + ".txt"
	if err := c.Put(context.Background(), key, "text/plain", "no-store", []byte("coco")); err != nil {
		t.Fatal(err)
	}
	res, err := http.Get(strings.TrimRight(public, "/") + "/" + key)
	if err != nil || res.StatusCode != http.StatusOK {
		t.Fatalf("public read: %v %v", res, err)
	}
	res.Body.Close()
	if err := c.Delete(context.Background(), key); err != nil {
		t.Fatal(err)
	}
}
