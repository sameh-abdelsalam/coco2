package domains

import (
	"context"
	"crypto/x509"
	"encoding/pem"
	"errors"
	"log/slog"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"time"
)

// Worker checks the domains whose turn came (DNS, certificate, renewal) and writes the
// certificates where nginx reads them by name: <CertDir>/<host>.crt and .key. Every server runs
// one, so each server has the files of every store.
type Worker struct {
	store        *Store
	resolver     Resolver
	issuer       Issuer
	platformHost string
	certDir      string
	log          *slog.Logger

	lastSync time.Time
	lastFull time.Time
}

// NewWorker builds the domains worker. certDir empty turns the file writing off (tests).
func NewWorker(store *Store, resolver Resolver, issuer Issuer, platformHost, certDir string, log *slog.Logger) *Worker {
	return &Worker{store: store, resolver: resolver, issuer: issuer, platformHost: platformHost, certDir: certDir, log: log}
}

// RunOnce checks up to five due domains, then writes any new or changed certificate.
func (w *Worker) RunOnce(ctx context.Context) error {
	due, err := w.store.claimDue(ctx, 5)
	if err != nil {
		return err
	}
	var errs []error
	for _, d := range due {
		res := w.check(ctx, d)
		if err := w.store.saveResult(ctx, d, res); err != nil {
			errs = append(errs, err) // one domain's failure never stops the others
		}
	}
	if err := w.syncFiles(ctx); err != nil {
		errs = append(errs, err)
	}
	return errors.Join(errs...)
}

// check decides one domain: is the DNS right, does it need a certificate (new, renewal, or a www
// the merchant asked for that the certificate does not cover yet).
func (w *Worker) check(ctx context.Context, d row) result {
	now := time.Now()
	retry := func(status, msg string) result {
		return result{Status: status, Message: msg, Attempts: d.Attempts + 1, Next: now.Add(nextCheck(d.Attempts + 1))}
	}
	platform := platformIPs(ctx, w.resolver, w.platformHost)
	if len(platform) == 0 {
		return result{Status: d.Status, Message: d.Message, Attempts: d.Attempts, Next: now.Add(5 * time.Minute), Away: d.Away}
	}
	ok, elsewhere, why := pointsAt(ctx, w.resolver, d.Domain, platform)
	if !ok {
		if d.Status == StatusActive {
			// The store keeps working on its certificate until it ends; the merchant is told why.
			return result{Status: StatusActive, Message: why, Attempts: d.Attempts + 1, Next: now.Add(nextCheck(d.Attempts + 1)), Away: true}
		}
		if elsewhere || d.Status == StatusReady {
			return w.prepare(ctx, d)
		}
		return retry(StatusPending, why)
	}
	wwwOK := true
	if d.WithWWW {
		wwwOK, _, _ = pointsAt(ctx, w.resolver, "www."+d.Domain, platform)
	}
	if (d.Status == StatusActive || d.Status == StatusReady) && d.CertExpiresAt != nil && time.Until(*d.CertExpiresAt) > renewBefore {
		// With the www option on, the certificate must cover www as well. If the record points
		// now but the stored certificate does not cover it, the check falls through and the
		// certificate is made again at once, so a record the merchant adds later is picked up in
		// minutes, not at the next renewal.
		if !d.WithWWW || (wwwOK && certCovers(d.CertPEM, "www."+d.Domain)) {
			return result{Status: StatusActive, Attempts: 0, Next: d.CertExpiresAt.Add(-renewBefore)}
		}
		if !wwwOK {
			// The store keeps working on its domain; the merchant is told why www does not open,
			// and the record is re-checked on the same backoff as a waiting DNS record.
			return result{Status: StatusActive, Message: w.wwwMissing(d.Domain), Attempts: d.Attempts + 1, Next: now.Add(nextCheck(d.Attempts + 1))}
		}
	}
	names := []string{d.Domain}
	if d.WithWWW && wwwOK {
		names = append(names, "www."+d.Domain)
	}
	if err := w.store.markIssuing(ctx, d); err != nil {
		return retry(StatusFailed, "تعذّر حفظ حالة الدومين، ستُعاد المحاولة.")
	}
	cert, key, notAfter, err := w.issuer.Issue(ctx, names)
	if err != nil {
		w.log.Warn("certificate failed", "domain", d.Domain, "error", err)
		if d.Status == StatusActive {
			return result{Status: StatusActive, Message: "تعذّر تجديد الشهادة، ستُعاد المحاولة تلقائيًا.", Attempts: d.Attempts + 1, Next: now.Add(nextCheck(d.Attempts + 1))}
		}
		return retry(StatusFailed, "تعذّر إصدار شهادة الأمان الآن، ستُعاد المحاولة تلقائيًا. تأكد أن السجل يشير إلى المنصة مباشرة.")
	}
	res := result{Status: StatusActive, Attempts: 0, Next: notAfter.Add(-renewBefore), CertPEM: cert, KeyPEM: key, ExpiresAt: notAfter}
	if d.WithWWW && !wwwOK {
		// The certificate does not cover www because the record is missing: the store works on
		// its domain, www does not open, and the record is re-checked on the DNS backoff.
		res.Message = w.wwwMissing(d.Domain)
		res.Attempts = 1
		res.Next = now.Add(nextCheck(1))
	}
	return res
}

// prepare makes the certificate of a domain whose previous website still works, proved by TXT
// records, so the store opens with no warning the moment the merchant changes the domain's record.
func (w *Worker) prepare(ctx context.Context, d row) result {
	now := time.Now()
	if d.CertPEM != "" && d.CertExpiresAt != nil && time.Until(*d.CertExpiresAt) > renewBefore {
		// The store already opens for a ready domain, so this check only moves it to active.
		return result{Status: StatusReady, Next: now.Add(5 * time.Minute),
			Message: "شهادة الأمان جاهزة. غيّر سجل الدومين ليشير إلى المنصة في الوقت الذي يناسبك. إذا كان الدومين على Cloudflare فأوقف البروكسي (السحابة البرتقالية) لهذا السجل."}
	}
	wait := func(status, msg string) result {
		return result{Status: status, Message: msg, Attempts: d.Attempts + 1, Next: now.Add(nextCheck(d.Attempts + 1))}
	}
	names := []string{d.Domain}
	if d.WithWWW {
		names = append(names, "www."+d.Domain)
	}
	const later = "تعذّر تجهيز شهادة الأمان الآن، ستُعاد المحاولة تلقائيًا. موقعك الحالي يعمل كما هو."
	o := d.Order
	if o == nil || time.Until(o.Expires) < 10*time.Minute || !slices.Equal(o.Names, names) {
		var err error
		if o, err = w.issuer.BeginTXT(ctx, names); err == nil {
			err = w.store.saveOrder(ctx, d, o)
		}
		if err != nil {
			w.log.Warn("certificate order failed", "domain", d.Domain, "error", err)
			return wait(StatusPending, later)
		}
	}
	if !hasTXT(ctx, w.resolver, o.TXT) {
		return wait(StatusPending, "موقعك الحالي يعمل كما هو. أضف سجل التحقق (TXT) الموضح لتُصدر شهادة الأمان قبل نقل الدومين.")
	}
	cert, key, notAfter, err := w.issuer.FinishTXT(ctx, o)
	if err != nil {
		w.log.Warn("certificate by TXT failed", "domain", d.Domain, "error", err)
		if errors.Is(err, ErrOrderDead) {
			if err := w.store.saveOrder(ctx, d, nil); err != nil {
				w.log.Warn("drop certificate order", "domain", d.Domain, "error", err)
			}
			return wait(StatusFailed, "لم يُقبل سجل التحقق. سيظهر سجل TXT جديد خلال دقائق، أضفه بدل السابق. موقعك الحالي يعمل كما هو.")
		}
		return wait(StatusPending, later)
	}
	return result{Status: StatusReady, Next: now.Add(5 * time.Minute), CertPEM: cert, KeyPEM: key, ExpiresAt: notAfter,
		Message: "شهادة الأمان جاهزة. غيّر سجل الدومين ليشير إلى المنصة في الوقت الذي يناسبك."}
}

// wwwMissing says the domain works but www does not, with the record that fixes it.
func (w *Worker) wwwMissing(domain string) string {
	return "الدومين يعمل، لكن سجل www لا يشير إلى المنصة؛ لن يفتح المتجر مع www حتى يُضاف سجل CNAME باسم " +
		relativeName("www."+domain) + " يشير إلى " + w.platformHost + "."
}

// certCovers reports whether the stored certificate's leaf covers host. A certificate that cannot
// be parsed counts as covered: this package always stores a real one, and re-issuing on a guess
// would only burn the issuer's rate limits.
func certCovers(certPEM string, host string) bool {
	block, _ := pem.Decode([]byte(certPEM))
	if block == nil {
		return true
	}
	c, err := x509.ParseCertificate(block.Bytes)
	if err != nil {
		return true
	}
	return slices.Contains(c.DNSNames, host)
}

// syncFiles writes the certificates changed since the last pass, and once an hour all of them
// (removing the files of domains that were deleted).
func (w *Worker) syncFiles(ctx context.Context) error {
	if w.certDir == "" {
		return nil
	}
	full := time.Since(w.lastFull) > time.Hour
	since := w.lastSync
	if full {
		since = time.Time{}
	}
	if err := os.MkdirAll(w.certDir, 0o750); err != nil {
		return err
	}
	start := time.Now()
	list, err := w.store.withCerts(ctx, since)
	if err != nil {
		return err
	}
	keep := map[string]bool{}
	for _, d := range list {
		hosts := []string{d.Domain}
		if d.WithWWW {
			hosts = append(hosts, "www."+d.Domain)
		}
		for _, h := range hosts {
			keep[h] = true // kept even when the key cannot be read: the files on disk may still work
		}
		key, err := w.store.keyPEM(d)
		if err != nil {
			w.log.Error("certificate key unreadable", "domain", d.Domain, "error", err)
			continue
		}
		for _, h := range hosts {
			if err := writeFile(filepath.Join(w.certDir, h+".crt"), []byte(d.CertPEM)); err != nil {
				return err
			}
			if err := writeFile(filepath.Join(w.certDir, h+".key"), key); err != nil {
				return err
			}
		}
	}
	if full {
		entries, err := os.ReadDir(w.certDir)
		if err != nil {
			return err
		}
		for _, e := range entries {
			host := strings.TrimSuffix(strings.TrimSuffix(e.Name(), ".crt"), ".key")
			if !keep[host] && (strings.HasSuffix(e.Name(), ".crt") || strings.HasSuffix(e.Name(), ".key")) {
				_ = os.Remove(filepath.Join(w.certDir, e.Name()))
			}
		}
		w.lastFull = start
	}
	w.lastSync = start.Add(-time.Second)
	return nil
}

// writeFile replaces a file in one step (nginx never reads half a certificate); readable by the
// group, so nginx can read it when it shares the CoCo Orders group.
func writeFile(path string, data []byte) error {
	if old, err := os.ReadFile(path); err == nil && string(old) == string(data) {
		return nil
	}
	// A unique temp name: every server runs a worker, and two writing the same certificate
	// must not share one temp file.
	f, err := os.CreateTemp(filepath.Dir(path), ".tmp-*")
	if err != nil {
		return err
	}
	tmp := f.Name()
	defer os.Remove(tmp)
	if err := f.Chmod(0o640); err != nil {
		f.Close()
		return err
	}
	if _, err := f.Write(data); err != nil {
		f.Close()
		return err
	}
	if err := f.Close(); err != nil {
		return err
	}
	return os.Rename(tmp, path)
}
