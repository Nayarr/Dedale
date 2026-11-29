# Mails de connexion (Resend + Supabase hébergé)

L'appli se connecte par **code à 6 chiffres** envoyé par mail. En local, les mails restent dans Mailpit (http://127.0.0.1:55324).
Sur le projet hébergé, Supabase n'envoie lui-même qu'à quelques adresses de test, avec une limite très basse : il faut un SMTP. On utilise **Resend**.

## 1. Domaine d'envoi

Resend n'envoie à n'importe quelle adresse (les étudiants UPEC) que depuis un **domaine vérifié**.
Sans domaine, il n'accepte que l'expéditeur `onboarding@resend.dev`, et seulement vers l'adresse du compte Resend : pratique pour un premier essai, pas pour l'appli.

- Il faut un nom de domaine (ex. `dedale.me`). Le pack GitHub Education propose un domaine gratuit pendant un an (voir https://education.github.com/pack).
- Dans Resend > **Domains** > *Add domain* : utiliser un sous-domaine d'envoi, par exemple `mail.dedale.me`, région **Ireland (eu-west-1)** (même région que le projet Supabase).
- Ajouter chez le registrar les enregistrements DNS affichés par Resend (DKIM `resend._domainkey`, SPF en `TXT` et `MX` sur le sous-domaine `send`), puis *Verify*. La vérification prend de quelques minutes à quelques heures.

## 2. Clé API Resend

Resend > **API Keys** > *Create API key* : nom `supabase-smtp`, permission **Sending access**, limitée au domaine vérifié.
La clé (`re_…`) ne s'affiche qu'une fois : la coller directement dans Supabase (étape 3), ne la mettre dans aucun fichier du dépôt.

## 3. SMTP dans Supabase

Dashboard du projet > **Authentication** > **Emails** > onglet **SMTP Settings** > *Enable custom SMTP* :

| Champ | Valeur |
|---|---|
| Sender email | `noreply@mail.dedale.me` (une adresse du domaine vérifié) |
| Sender name | `Dédale` |
| Host | `smtp.resend.com` |
| Port | `465` |
| Username | `resend` |
| Password | la clé API Resend |
| Minimum interval between emails | `60` secondes (l'appli propose « Renvoyer le code » après 60 s) |

Puis **Authentication** > **Rate Limits** : « Rate limit for sending emails » à `100` par heure pour commencer (l'offre gratuite de Resend autorise 100 mails par jour et 3 000 par mois).

## 4. Longueur du code

**Authentication** > **Sign In / Providers** > **Email** : « Email OTP Length » à `6` (l'écran de l'appli a 6 cases ; certains projets récents sont réglés sur 8 par défaut). « Email OTP Expiration » : `3600` secondes.

## 5. Modèles de mail

**Authentication** > **Emails** > onglet **Templates**. Pour **Confirm signup** (premier mail d'un nouveau compte, l'option « Confirm email » étant active) et **Magic Link** (comptes existants) :

- Subject : `Ton code Dédale : {{ .Token }}`
- Body : coller le contenu de [`supabase/templates/code.html`](../supabase/templates/code.html)

Le Supabase local utilise déjà ce fichier (`supabase/config.toml`), ce qui permet de voir le rendu dans Mailpit.

## 6. Réservé aux adresses UPEC

**Authentication** > **Hooks** > *Add hook* > **Before User Created** > type *Postgres* > schéma `public`, fonction `hook_before_user_created`.
Sans ce hook, n'importe quelle adresse peut créer un compte.

## 7. Tester

```powershell
npm run docker:up:hosted
```

Ouvrir http://localhost:8080, entrer son adresse UPEC : le mail « Ton code Dédale » doit arriver (penser aux spams). Les envois sont visibles dans Resend > **Emails**, les erreurs dans Supabase > **Logs** > *Auth*.

| Symptôme | Cause probable |
|---|---|
| Aucun mail, erreur « Error sending confirmation email » | SMTP mal rempli (clé, port, expéditeur hors du domaine vérifié) |
| « Email rate limit exceeded » | Limite d'envoi atteinte (étape 3) |
| Le mail contient un lien au lieu d'un code | Modèle non modifié (étape 5) |
| Le code a 8 chiffres | Longueur du code (étape 4) |
| Une adresse non UPEC peut s'inscrire | Hook non activé (étape 6) |
| Mail dans les spams | Domaine trop récent ou DNS incomplet (vérifier DKIM et SPF dans Resend) |
