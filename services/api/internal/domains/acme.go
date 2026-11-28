package domains

import (
	"context"
	"crypto"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/x509"
	"encoding/pem"
	"errors"
	"fmt"
	"time"

	"golang.org/x/crypto/acme"
)

// Issuer makes a certificate for the given names (the first is the main one). The ACME issuer is
// used in production; tests use a fake.
type Issuer interface {
	Issue(ctx context.Context, names []string) (certPEM, keyPEM []byte, notAfter time.Time, err error)
}

// Challenges keeps the answers Let's Encrypt reads at /.well-known/acme-challenge/<token>. They
// live in the database so whichever server receives the check can answer it.
type Challenges interface {
	PutChallenge(ctx context.Context, token, keyAuth string) error
	DeleteChallenge(ctx context.Context, token string) error
}

// AccountKeys gives the platform's ACME account key, made once and kept in the database.
type AccountKeys interface {
	AccountKey(ctx context.Context) (crypto.Signer, error)
}

// ACMEIssuer gets certificates from Let's Encrypt (or the directory in ACME_DIRECTORY, such as the
// staging one) with the HTTP check.
type ACMEIssuer struct {
	Directory  string
	Email      string
	Keys       AccountKeys
	Challenges Challenges
}

// LetsEncrypt is the production directory.
const LetsEncrypt = "https://acme-v02.api.letsencrypt.org/directory"

func (a *ACMEIssuer) client(ctx context.Context) (*acme.Client, error) {
	key, err := a.Keys.AccountKey(ctx)
	if err != nil {
		return nil, err
	}
	dir := a.Directory
	if dir == "" {
		dir = LetsEncrypt
	}
	c := &acme.Client{Key: key, DirectoryURL: dir, UserAgent: "koko-orders"}
	acct := &acme.Account{}
	if a.Email != "" {
		acct.Contact = []string{"mailto:" + a.Email}
	}
	if _, err := c.Register(ctx, acct, acme.AcceptTOS); err != nil && !errors.Is(err, acme.ErrAccountAlreadyExists) {
		return nil, fmt.Errorf("acme register: %w", err)
	}
	return c, nil
}

// Issue proves each name with the HTTP check, then asks for the certificate.
func (a *ACMEIssuer) Issue(ctx context.Context, names []string) ([]byte, []byte, time.Time, error) {
	ctx, cancel := context.WithTimeout(ctx, 3*time.Minute)
	defer cancel()
	c, err := a.client(ctx)
	if err != nil {
		return nil, nil, time.Time{}, err
	}
	order, err := c.AuthorizeOrder(ctx, acme.DomainIDs(names...))
	if err != nil {
		return nil, nil, time.Time{}, fmt.Errorf("acme order: %w", err)
	}
	for _, u := range order.AuthzURLs {
		z, err := c.GetAuthorization(ctx, u)
		if err != nil {
			return nil, nil, time.Time{}, err
		}
		if z.Status == acme.StatusValid {
			continue
		}
		var chal *acme.Challenge
		for _, ch := range z.Challenges {
			if ch.Type == "http-01" {
				chal = ch
			}
		}
		if chal == nil {
			return nil, nil, time.Time{}, errors.New("acme: no http-01 challenge")
		}
		keyAuth, err := c.HTTP01ChallengeResponse(chal.Token)
		if err != nil {
			return nil, nil, time.Time{}, err
		}
		if err := a.Challenges.PutChallenge(ctx, chal.Token, keyAuth); err != nil {
			return nil, nil, time.Time{}, err
		}
		_, err = c.Accept(ctx, chal)
		if err == nil {
			_, err = c.WaitAuthorization(ctx, z.URI)
		}
		_ = a.Challenges.DeleteChallenge(context.WithoutCancel(ctx), chal.Token)
		if err != nil {
			return nil, nil, time.Time{}, fmt.Errorf("acme check for %s: %w", z.Identifier.Value, err)
		}
	}
	if order, err = c.WaitOrder(ctx, order.URI); err != nil {
		return nil, nil, time.Time{}, fmt.Errorf("acme wait: %w", err)
	}
	key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		return nil, nil, time.Time{}, err
	}
	csr, err := x509.CreateCertificateRequest(rand.Reader, &x509.CertificateRequest{DNSNames: names}, key)
	if err != nil {
		return nil, nil, time.Time{}, err
	}
	ders, _, err := c.CreateOrderCert(ctx, order.FinalizeURL, csr, true)
	if err != nil {
		return nil, nil, time.Time{}, fmt.Errorf("acme certificate: %w", err)
	}
	leaf, err := x509.ParseCertificate(ders[0])
	if err != nil {
		return nil, nil, time.Time{}, err
	}
	var chain []byte
	for _, d := range ders {
		chain = append(chain, pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: d})...)
	}
	keyDER, err := x509.MarshalECPrivateKey(key)
	if err != nil {
		return nil, nil, time.Time{}, err
	}
	return chain, pem.EncodeToMemory(&pem.Block{Type: "EC PRIVATE KEY", Bytes: keyDER}), leaf.NotAfter, nil
}

// newAccountKey makes the platform's account key (once).
func newAccountKey() (*ecdsa.PrivateKey, []byte, error) {
	key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		return nil, nil, err
	}
	der, err := x509.MarshalECPrivateKey(key)
	return key, der, err
}
