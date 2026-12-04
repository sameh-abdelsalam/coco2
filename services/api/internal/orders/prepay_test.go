package orders

import "testing"

func TestPrepayTimeoutCap(t *testing.T) {
	// A setting saved before the one-hour cap is read capped; a reminder after the end is allowed.
	p := PrepayOf(&PrepaySettings{TimeoutMinutes: 7 * 24 * 60, ReminderAuto: true, ReminderMinutes: 120})
	if p.TimeoutMinutes != MaxTransferMinutes || p.ReminderMinutes != 120 || len(p.Validate()) != 0 {
		t.Fatalf("got timeout %d reminder %d", p.TimeoutMinutes, p.ReminderMinutes)
	}
	if d := DefaultPrepay(); d.TimeoutMinutes != 30 || len(d.Validate()) != 0 {
		t.Fatalf("default %+v", d)
	}
	for _, m := range []int{0, MaxTransferMinutes + 1} {
		bad := DefaultPrepay()
		bad.TimeoutMinutes = m
		if bad.Validate()["timeoutMinutes"] == "" {
			t.Fatalf("%d minutes accepted", m)
		}
	}
	ok := DefaultPrepay()
	ok.TimeoutMinutes = MaxTransferMinutes
	if len(ok.Validate()) != 0 {
		t.Fatal("60 minutes refused")
	}
}
