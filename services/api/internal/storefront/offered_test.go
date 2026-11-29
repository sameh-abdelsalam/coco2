package storefront

import (
	"testing"

	"koko/services/api/internal/integrations"
)

// A transfer method is offered only with a wallet number or address to transfer to; cash on
// delivery needs none (third live review, H-3).
func TestPaymentMethodsNeedAnAccount(t *testing.T) {
	app := func(id string, accounts ...string) integrations.Integration {
		return integrations.Integration{ID: id, Kind: "payment", Installed: true, Enabled: true,
			Settings: integrations.IntegrationSettings{Accounts: accounts}}
	}
	apps := []integrations.Integration{
		app("vodafone-cash", " "),
		app("instapay", "shop@instapay"),
		app(CODMethod),
	}
	got := paymentMethods(apps)
	if len(got) != 2 || got[0].ID != CODMethod || got[1].ID != "instapay" || len(got[1].Accounts) != 1 {
		t.Fatalf("offered: %+v", got)
	}
	if paymentApp(apps, "vodafone-cash") != nil {
		t.Fatal("a wallet without a number must not be accepted at checkout")
	}
	if paymentApp(apps, "instapay") == nil || paymentApp(apps, CODMethod) == nil {
		t.Fatal("instapay and cash on delivery must be accepted")
	}
}
