package mail

import (
	"bufio"
	"context"
	"net"
	"strconv"
	"strings"
	"testing"
)

// A relay that accepts the message then drops the connection on QUIT still delivered it.
func TestSendQuitFailureAfterAccept(t *testing.T) {
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer ln.Close()
	go func() {
		conn, err := ln.Accept()
		if err != nil {
			return
		}
		defer conn.Close()
		r := bufio.NewReader(conn)
		_, _ = conn.Write([]byte("220 relay\r\n"))
		for {
			line, err := r.ReadString('\n')
			if err != nil {
				return
			}
			switch {
			case strings.HasPrefix(line, "EHLO"), strings.HasPrefix(line, "HELO"):
				_, _ = conn.Write([]byte("250 relay\r\n"))
			case strings.HasPrefix(line, "MAIL"), strings.HasPrefix(line, "RCPT"):
				_, _ = conn.Write([]byte("250 ok\r\n"))
			case strings.HasPrefix(line, "DATA"):
				_, _ = conn.Write([]byte("354 go\r\n"))
				for {
					l, err := r.ReadString('\n')
					if err != nil || l == ".\r\n" {
						break
					}
				}
				_, _ = conn.Write([]byte("250 accepted\r\n"))
			case strings.HasPrefix(line, "QUIT"):
				return // drop without the 221
			}
		}
	}()
	host, portS, _ := net.SplitHostPort(ln.Addr().String())
	port, _ := strconv.Atoi(portS)
	s := NewSender(host, port, "no-reply@example.com", "CoCo")
	if err := s.Send(context.Background(), Message{To: "a@b.co", Subject: "x", Text: "y", HTML: "<p>y</p>"}); err != nil {
		t.Fatalf("accepted message reported failed: %v", err)
	}
}

// One plain recipient only: a comma must not smuggle a second address into the To header.
func TestSendRefusesSmuggledRecipient(t *testing.T) {
	s := NewSender("127.0.0.1", 1, "from@example.com", "CoCo")
	for _, to := range []string{"a@example.com,b@example.com", "a@example.com\r\nBcc: b@example.com", "Name <a@example.com>", "a@@example.com"} {
		if err := s.Send(context.Background(), Message{To: to, Subject: "x"}); err == nil ||
			!strings.Contains(err.Error(), "bad recipient") {
			t.Fatalf("%q: %v", to, err)
		}
	}
}
