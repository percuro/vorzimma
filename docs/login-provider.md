# vorzimma as the login for your apps

With `LOGIN_PROVIDER=on` vorzimma is an OpenID Connect provider for the other apps of the household: people log in once, here, and the apps open without a login of their own. It is off unless you switch it on, and nothing else needs it. If you already run a provider (Authelia, Authentik, Pocket ID, Keycloak, …), keep it: it can do more, and vorzimma itself can use it too ([Login through your own provider](oidc.md)).

It suits a household whose only accounts are the ones in vorzimma. It is deliberately small:

- **Apps are registered by an admin.** There is no registration from outside, and therefore no page that asks people whether they trust an app.
- **Every active account may log in to every registered app.** What a person may do there is decided by the app.
- **One flow only:** authorization code with PKCE (S256), confidential clients.
- **Passwords only.** vorzimma has no passkeys and no second factor. People whose account is linked to another provider can log in through that one on the way.

## Switching it on

1. Set `LOGIN_PROVIDER=on` and restart. `PUBLIC_URL` is the issuer: it must be the `https` address people use, and it must not change later, because the apps know the accounts by it.
2. *Administration → Login for apps → Add an app to log in to*. The apps of the household are offered with a tap; for any other app enter a name and its redirect address.
3. Copy the four lines into the app's configuration and restart it. The secret is shown this once; *New secret* makes another one and ends the old one at once.

```env
OIDC_ISSUER=https://home.example.org
OIDC_CLIENT_ID=…
OIDC_CLIENT_SECRET=…
OIDC_LABEL=vorzimma
```

4. In the app, people link their existing account in the profile, or new accounts are created with an invitation or on the first login: that is the app's own setting (`OIDC_AUTO_CREATE`, see its documentation).

The app's server has to reach vorzimma at `PUBLIC_URL`. Once an app is registered here, vorzimma's links into it lead through this login by themselves.

## What an app needs to know

| | |
|---|---|
| Discovery | `https://home.example.org/.well-known/openid-configuration` |
| Flow | `response_type=code`, `response_mode=query`, PKCE with `S256` |
| Client authentication | `client_secret_basic` or `client_secret_post` |
| Scopes | `openid`, `profile` (name, username, language), `email` |
| ID token | RS256, valid 10 minutes, with `sub`, `auth_time`, `nonce` and `at_hash`; name and address are at the userinfo endpoint |
| Access token | opaque, 10 minutes, for the userinfo endpoint only |
| `prompt` | `none`, `login`; `max_age` and `id_token_hint` are respected |

There are no refresh tokens, no implicit flow, no request objects and no logout for all apps: logging out of vorzimma leaves the sessions in the apps as they are, and an app ends them after its own time. An e-mail address is only passed on once it has been confirmed in vorzimma.

An app that cannot do PKCE can be let in without it, through the API only: `PATCH /api/v1/admin/clients/<number>` with `{"requires_pkce": false}`.

## How it is protected

- The redirect address must match the registered one exactly. With an unknown app or address the browser is not sent on; the page says what is wrong.
- Where an app asks for a new login (`prompt=login`, or `max_age` is over), only one that really took place counts: the password, or another provider that was told to ask again and says when it did. Being let in by that provider without a question is enough for going on to an app, not for this.
- A code works once, for 60 seconds, for the app it was made for. If it turns up a second time, the login it belongs to is ended.
- Client secrets, codes and access tokens are stored only as hashes. The signing key is kept encrypted with `SECRETS_KEY`; a copy of the database alone cannot sign.
- A wrong secret counts towards a rate limit. Registering, changing and removing apps, and logins to them, are in the [security log](self-hosting.md#security-log).
- Resetting a password, deactivating or deleting an account ends its unfinished logins at once. Sessions that already exist in an app belong to the app.

**If the signing key may have leaked**, replace it. Nobody is logged out, and the apps fetch the new one by themselves:

```bash
docker compose exec app python -m app.cli.new_signing_key
```

After restoring a backup with another `SECRETS_KEY`, vorzimma makes a new signing key by itself.

## Switching it off, or changing to another provider

Remove the four lines in the apps first, or people cannot log in there: anyone without a password in the app needs one, or another provider, before. With `LOGIN_PROVIDER=off` none of the addresses above exist any more; the registered apps stay in the database and work again when it is switched on. An app's accounts are tied to the issuer, so after changing the provider people link their accounts again.

## How it is tested

Every rule above has a test (`backend/tests/test_provider.py`), and the browser tests log in to an app through it (`e2e/tests/provider.spec.ts`). It is also checked with the [conformance suite of the OpenID Foundation](https://openid.net/certification/about-conformance-suite/), see [Development](development.md#the-login-provider-against-the-conformance-suite). It is not certified.
