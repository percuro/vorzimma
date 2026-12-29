# All eight apps together

vorzimma is the front hall; the other seven are the rooms. Each app runs on its own and is worth it on its own. This page sets up all of them, or the ones you want, on one host: one login, one start page, and the everyday things of every app done from there.

| App | For | Address in the example |
|---|---|---|
| vorzimma | the household's overview | `home.example.org` |
| [kochma](https://github.com/percuro/kochma) | recipes, meal plan, shopping list, pantry | `kitchen.example.org` |
| [pomale](https://github.com/percuro/pomale) | habits | `habits.example.org` |
| [fahrma](https://github.com/percuro/fahrma) | shared cars | `cars.example.org` |
| [machma](https://github.com/percuro/machma) | chores and tasks | `chores.example.org` |
| [rennma](https://github.com/percuro/rennma) | training, with data from Garmin | `training.example.org` |
| [leistma](https://github.com/percuro/leistma) | money and pension, for oneself | `money.example.org` |
| [teilma](https://github.com/percuro/teilma) | shared expenses | `split.example.org` |

You need a host with Docker (Compose 2.20 or newer), ports 80 and 443 open to it, and a domain whose names above point to the host; one wildcard entry (`*.example.org`) is enough. All eight apps together take about 800 MB of memory when they are little used; 2 GB for the host is a good start.

Already have a reverse proxy, or run some of the apps? Then take what is different from [Connecting](#3-connect-them) on; the installation of a single app is in its own `docs/self-hosting.md`.

## 1. Start vorzimma

```bash
mkdir suite && cd suite
base=https://raw.githubusercontent.com/percuro/vorzimma/main/examples/suite
curl -fsSLO "$base/compose.yaml" -fsSLO "$base/Caddyfile"

printf 'DOMAIN=example.org\nDEFAULT_TIMEZONE=Europe/Vienna\n' > .env   # your domain, your time zone
touch kochma.env pomale.env fahrma.env machma.env                      # settings of the single apps
for app in vorzimma rennma leistma teilma; do                          # these four encrypt what they store
  echo "SECRETS_KEY=$(openssl rand -base64 32 | tr '+/' '-_')" > "$app.env"
done
echo 'LOGIN_PROVIDER=on' >> vorzimma.env
chmod 600 ./*.env

docker compose up -d caddy vorzimma
docker compose logs vorzimma
```

The log shows a setup token. Open `https://home.example.org/setup`, enter it and create the first account; it is the admin's. Keep a copy of the four `SECRETS_KEY` lines apart from the backups.

**Do not want an app?** Remove its service and its volume from `compose.yaml` and its block from the `Caddyfile` (for teilma also the line `TEILMA_URL` of leistma).

## 2. One login for all

`LOGIN_PROVIDER=on` makes vorzimma the login for the others: whoever is logged in there opens them without another password. If you have a provider of your own (Authelia, Authentik, Pocket ID, Keycloak, …), use that one for all eight instead, see [Login through your own provider](oidc.md); if you prefer a password per app, skip this step and go on with `docker compose up -d`.

1. In vorzimma, under *Administration → Apps*, add the apps with their addresses. As *Address for the server* you can enter the short way inside Docker, for example `http://kochma:8000`.
2. Under *Administration → Login for apps*, tap each app. vorzimma shows four lines, once. Append them to that app's file, for kochma to `kochma.env`:

   ```env
   OIDC_ISSUER=https://home.example.org
   OIDC_CLIENT_ID=…
   OIDC_CLIENT_SECRET=…
   OIDC_LABEL=vorzimma
   ```
3. Start the rest and look up the setup tokens:

   ```bash
   docker compose up -d
   docker compose logs | grep -A 2 'setup token'
   ```
4. Open `/setup` of each app, for example `https://kitchen.example.org/setup`, enter its token and a name, and choose *Continue with vorzimma*. That account is linked and is the app's admin.

What the login can do and what it cannot is in [vorzimma as the login for your apps](login-provider.md).

## 3. Connect them

The start page asks each app with a key of its own for each person, and gets it by *Connect*:

1. Create the household in kochma and machma, and the group in fahrma and teilma, once.
2. Everyone goes to their profile in vorzimma, *Connected with*, and chooses *Connect* at each app they use.

The app opens, says in words what vorzimma may do, and one tap leads back. The addresses in `compose.yaml` already tell the apps which vorzimma may ask (`VORZIMMA_URL`). More about it, and about what vorzimma shows of each app: [The apps and their keys](sources.md).

leistma can also hand a booking on to teilma; `TEILMA_URL` in the example switches that on. Each person connects it with a key from teilma, see [Sharing a booking](https://github.com/percuro/leistma/blob/main/docs/sharing.md).

## 4. Bring in the others

1. Invite them in vorzimma (*Administration → Invitations*) and tick the apps they should get. The first time vorzimma asks you to allow that in each app, see [Inviting people to the apps as well](sources.md#inviting-people-to-the-apps-as-well).
2. They open the link, choose a name and a password (their only one) and are led through the apps: in each, *Continue with vorzimma* takes them in and connects it. In kochma, machma and fahrma they land in the household or group you chose.
3. Whoever has an account in an app already connects it with that one: *First steps* asks, and so does the profile.

A screen on the kitchen wall needs no account: *Administration → Displays on the wall* makes a link that is good once and shows meals, chores and events, nothing about money or training.

## Running it

**Updates.** kochma and pomale follow their major version, the others name an exact one while they are pre-releases. Raise it in `compose.yaml` when a [release](https://github.com/percuro/vorzimma/releases) is out, then:

```bash
docker compose pull && docker compose up -d
```

Update the other apps first and vorzimma last: it asks each app what it can do and leaves out what an older one does not know yet, so nothing breaks in between. Each app migrates its database at the start; make a backup before.

**Backups.** Every app has a volume of its own and the same command for a consistent copy while it runs:

```bash
for app in vorzimma kochma pomale fahrma machma rennma leistma teilma; do
  docker compose exec -T "$app" python -m app.cli.dump_sql > "$app.sql"
done
```

Three apps keep photos as files beside the database: kochma in `/data/photos`, fahrma and teilma in `/data/receipts`. Copy them after the dump, for example with `docker compose cp kochma:/data/photos ./kochma-photos`. How to restore is in each app's `docs/self-hosting.md`.

**Verifying the images.** All are signed; the command is in each app's `docs/self-hosting.md` under *Verify the image*.

## When something does not work

| What you see | Why |
|---|---|
| *This instance is not set up with vorzimma* in an app | `VORZIMMA_URL` is missing there or is not vorzimma's `PUBLIC_URL`, letter for letter |
| The login says that the provider cannot be reached | The app's container cannot open `https://home.example.org`. In the example Caddy answers to the public names inside Docker as well (`aliases`); with your own proxy, check from inside the container |
| The login ends with *redirect address* | The app's address in vorzimma is not its `PUBLIC_URL` |
| An app stands in vorzimma as *not reachable* | Test the address for the server, or leave it empty |
| Certificates of an own CA | Mount the CA's file into every app and set `SSL_CERT_FILE` to it |
