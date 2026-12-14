// Package mail sends the platform's own emails (sign-up codes) through the server's mail relay.
//
// On the server that relay is the local Postfix, which signs every message with DKIM for
// cocoorders.com. The connection stays on the machine, so no TLS or login is used.
package mail

import (
	"bytes"
	"context"
	"encoding/base64"
	"fmt"
	"mime"
	"mime/multipart"
	"net"
	"net/mail"
	"net/smtp"
	"net/textproto"
	"strings"
	"time"
)

// Message is one email with an HTML body and a plain-text body for clients that do not show HTML.
type Message struct {
	To      string
	Subject string
	HTML    string
	Text    string
}

// Sender delivers messages through one SMTP relay.
type Sender struct {
	addr     string
	from     string
	fromName string
}

// NewSender returns a sender for the relay at host:port, sending as "fromName <from>".
func NewSender(host string, port int, from, fromName string) *Sender {
	return &Sender{addr: net.JoinHostPort(host, fmt.Sprint(port)), from: from, fromName: fromName}
}

// Send hands the message to the relay. It fails when the relay refuses it or cannot be reached.
func (s *Sender) Send(ctx context.Context, m Message) error {
	// One plain address only: a comma would put a second recipient in the To header while
	// the envelope went to the first string as written.
	if addr, err := mail.ParseAddress(m.To); err != nil || addr.Address != m.To || strings.Count(m.To, "@") != 1 {
		return fmt.Errorf("mail: bad recipient")
	}
	body, err := s.build(m)
	if err != nil {
		return err
	}
	d := net.Dialer{Timeout: 10 * time.Second}
	conn, err := d.DialContext(ctx, "tcp", s.addr)
	if err != nil {
		return fmt.Errorf("mail: dial: %w", err)
	}
	_ = conn.SetDeadline(time.Now().Add(30 * time.Second))
	host, _, _ := net.SplitHostPort(s.addr)
	c, err := smtp.NewClient(conn, host)
	if err != nil {
		_ = conn.Close()
		return fmt.Errorf("mail: hello: %w", err)
	}
	defer c.Close()
	if err := c.Mail(s.from); err != nil {
		return fmt.Errorf("mail: from: %w", err)
	}
	if err := c.Rcpt(m.To); err != nil {
		return fmt.Errorf("mail: to: %w", err)
	}
	w, err := c.Data()
	if err != nil {
		return fmt.Errorf("mail: data: %w", err)
	}
	if _, err := w.Write(body); err != nil {
		return fmt.Errorf("mail: write: %w", err)
	}
	if err := w.Close(); err != nil {
		return fmt.Errorf("mail: send: %w", err)
	}
	// The relay accepted the message; a failed QUIT after that is not a failed send, and
	// reporting one would make callers throw away a code that is already in the inbox.
	_ = c.Quit()
	return nil
}

// build writes a multipart/alternative message; both parts are UTF-8 in base64.
func (s *Sender) build(m Message) ([]byte, error) {
	var buf bytes.Buffer
	mw := multipart.NewWriter(&buf)
	head := []string{
		"From: " + mime.BEncoding.Encode("utf-8", s.fromName) + " <" + s.from + ">",
		"To: " + m.To,
		"Subject: " + mime.BEncoding.Encode("utf-8", m.Subject),
		"Date: " + time.Now().Format(time.RFC1123Z),
		"Message-ID: <" + fmt.Sprintf("%d", time.Now().UnixNano()) + "@" + domainOf(s.from) + ">",
		"MIME-Version: 1.0",
		"Content-Type: multipart/alternative; boundary=" + mw.Boundary(),
	}
	var out bytes.Buffer
	out.WriteString(strings.Join(head, "\r\n") + "\r\n\r\n")
	for _, part := range []struct{ kind, body string }{{"text/plain", m.Text}, {"text/html", m.HTML}} {
		pw, err := mw.CreatePart(textproto.MIMEHeader{
			"Content-Type":              {part.kind + "; charset=utf-8"},
			"Content-Transfer-Encoding": {"base64"},
		})
		if err != nil {
			return nil, err
		}
		enc := base64.StdEncoding.EncodeToString([]byte(part.body))
		for len(enc) > 76 {
			_, _ = pw.Write([]byte(enc[:76] + "\r\n"))
			enc = enc[76:]
		}
		_, _ = pw.Write([]byte(enc + "\r\n"))
	}
	if err := mw.Close(); err != nil {
		return nil, err
	}
	out.Write(buf.Bytes())
	return out.Bytes(), nil
}

func domainOf(addr string) string {
	if i := strings.LastIndex(addr, "@"); i >= 0 {
		return addr[i+1:]
	}
	return "localhost"
}
