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
	// BeginTXT opens an order proved by TXT records, for a domain another website still uses;
	// FinishTXT makes the certificate once they are in place. ErrOrderDead asks for a new order.
	BeginTXT(ctx context.Context, names []string) (*PendingOrder, error)
	FinishTXT(ctx context.Context, o *PendingOrder) (certPEM, keyPEM []byte, notAfter time.Time, err error)
}

// PendingOrder is a certificate order waiting for its TXT records (store_domains.dns_order).
type PendingOrder struct {
	URL     string    `json:"url"`
	Names   []string  `json:"names"`
	TXT     []TXT     `json:"txt"`
	Expires time.Time `json:"expires"`
}

// TXT is one record that proves the merchant owns a name.
type TXT struct {
	Host  string `json:"host"`
	Value string `json:"value"`
}

// ErrOrderDead is an order the certificate company refused or dropped: its records are no use.
var ErrOrderDead = errors.New("certificate order is dead")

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
	c := &acme.Client{Key: key, DirectoryURL: dir, UserAgent: "coco-orders"}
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
	return finish(ctx, c, order.URI, names)
}

// BeginTXT opens the order and reads the record each name needs (a name proved lately needs none).
func (a *ACMEIssuer) BeginTXT(ctx context.Context, names []string) (*PendingOrder, error) {
	ctx, cancel := context.WithTimeout(ctx, time.Minute)
	defer cancel()
	c, err := a.client(ctx)
	if err != nil {
		return nil, err
	}
	order, err := c.AuthorizeOrder(ctx, acme.DomainIDs(names...))
	if err != nil {
		return nil, fmt.Errorf("acme order: %w", err)
	}
	out := &PendingOrder{URL: order.URI, Names: names, TXT: []TXT{}, Expires: order.Expires}
	if out.Expires.IsZero() {
		out.Expires = time.Now().Add(24 * time.Hour)
	}
	for _, u := range order.AuthzURLs {
		z, err := c.GetAuthorization(ctx, u)
		if err != nil {
			return nil, err
		}
		if z.Status == acme.StatusValid {
			continue
		}
		chal := dnsChallenge(z)
		if chal == nil {
			return nil, errors.New("acme: no dns-01 challenge")
		}
		value, err := c.DNS01ChallengeRecord(chal.Token)
		if err != nil {
			return nil, err
		}
		out.TXT = append(out.TXT, TXT{Host: "_acme-challenge." + z.Identifier.Value, Value: value})
	}
	return out, nil
}

func dnsChallenge(z *acme.Authorization) *acme.Challenge {
	for _, ch := range z.Challenges {
		if ch.Type == "dns-01" {
			return ch
		}
	}
	return nil
}

// FinishTXT proves each name with its TXT record and asks for the certificate.
func (a *ACMEIssuer) FinishTXT(ctx context.Context, o *PendingOrder) ([]byte, []byte, time.Time, error) {
	ctx, cancel := context.WithTimeout(ctx, 3*time.Minute)
	defer cancel()
	fail := func(err error) ([]byte, []byte, time.Time, error) {
		var refused *acme.AuthorizationError
		var order *acme.OrderError
		var answer *acme.Error
		if errors.As(err, &refused) || errors.As(err, &order) ||
			(errors.As(err, &answer) && answer.StatusCode >= 400 && answer.StatusCode < 500 && answer.StatusCode != 429) {
			err = errors.Join(ErrOrderDead, err)
		}
		return nil, nil, time.Time{}, err
	}
	c, err := a.client(ctx)
	if err != nil {
		return nil, nil, time.Time{}, err
	}
	order, err := c.GetOrder(ctx, o.URL)
	if err != nil {
		return fail(err)
	}
	for _, u := range order.AuthzURLs {
		z, err := c.GetAuthorization(ctx, u)
		if err != nil {
			return fail(err)
		}
		if z.Status == acme.StatusValid {
			continue
		}
		chal := dnsChallenge(z)
		if chal == nil || z.Status != acme.StatusPending {
			return fail(errors.Join(ErrOrderDead, errors.New("acme: authorization is "+z.Status)))
		}
		if chal.Status == acme.StatusPending { // already accepted by a check that was cut short: only wait
			if _, err := c.Accept(ctx, chal); err != nil {
				return fail(err)
			}
		}
		if _, err := c.WaitAuthorization(ctx, u); err != nil {
			return fail(err)
		}
	}
	cert, key, notAfter, err := finish(ctx, c, o.URL, o.Names)
	if err != nil {
		return fail(err)
	}
	return cert, key, notAfter, nil
}

// finish asks for the certificate of an order whose names are proved.
func finish(ctx context.Context, c *acme.Client, orderURL string, names []string) ([]byte, []byte, time.Time, error) {
	order, err := c.WaitOrder(ctx, orderURL)
	if err != nil {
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
	if len(ders) == 0 {
		return nil, nil, time.Time{}, errors.New("domains: certificate answer was empty")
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
