package auth

import (
	"golang.org/x/crypto/bcrypt"
)

// HashSecret hashes a password with bcrypt.
func HashSecret(plain string) (string, error) {
	b, err := bcrypt.GenerateFromPassword([]byte(plain), bcrypt.DefaultCost)
	if err != nil {
		return "", err
	}
	return string(b), nil
}

// VerifySecret checks a plaintext password against a bcrypt hash.
func VerifySecret(hash, plain string) bool {
	if hash == "" || plain == "" {
		return false
	}
	return bcrypt.CompareHashAndPassword([]byte(hash), []byte(plain)) == nil
}

// loginDummyHash makes a missing address in Login cost the same bcrypt work as a wrong password
// (audit A15), so the answer time never tells which addresses have an account.
var loginDummyHash = mustHashSecret("koko login timing")

func mustHashSecret(plain string) string {
	h, err := HashSecret(plain)
	if err != nil {
		panic("auth: bcrypt is unavailable: " + err.Error())
	}
	return h
}
