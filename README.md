# Vitaform · Réservation des séances

Site gratuit pour réserver sa place aux séances Vitaform.

- `index.html` : la page que les participants ouvrent pour réserver (et annuler).
- `admin.html` : l'espace coach, protégé par un code (voir les inscrits, ajouter ou supprimer des séances, retirer ou ajouter quelqu'un).
- `Code.gs` : le script Google qui enregistre tout dans un Google Sheets.

Hébergement : GitHub Pages (gratuit). Données : Google Sheets (gratuit). Rien d'autre.

## Réglages par défaut

Dans `Code.gs`, en haut du fichier :

| Réglage | Par défaut | Rôle |
|---|---|---|
| `CODE_ADMIN` | `CHANGE-MOI` | code pour ouvrir l'espace coach (à changer, sinon l'admin refuse de s'ouvrir) |
| `PLACES_PAR_DEFAUT` | 25 | places proposées quand on crée une séance (modifiable séance par séance) |
| `ANNULATION_AUTORISEE` | `true` | les participants peuvent annuler eux-mêmes |
| `ANNULATION_HEURES_AVANT` | 2 | jusqu'à 2 h avant la séance |
| `OUVERTURE_DIMANCHE_HEURE` | 8 | les réservations d'une semaine ouvrent le dimanche d'avant à 8h (-1 pour toujours ouvert) |

## Installation (une seule fois, 10 minutes)

### 1. Le Google Sheets et son script

1. Crée un Google Sheets vide, nomme-le « Vitaform réservations ».
2. Menu **Extensions › Apps Script**.
3. Efface le contenu de `Code.gs` et colle à la place tout le fichier `Code.gs` de ce dépôt.
4. Ligne `CODE_ADMIN` : remplace `CHANGE-MOI` par ton code coach. Enregistre (icône disquette).
5. En haut, choisis la fonction `installer` puis clique **Exécuter**. Google demande l'autorisation : « Examiner les autorisations », ton compte, « Paramètres avancés », « Accéder à Vitaform (non sécurisé) », « Autoriser ». C'est normal : c'est ton propre script.
6. Clique **Déployer › Nouveau déploiement**. Roue dentée › **Application Web**.
   - Exécuter en tant que : **Moi**
   - Qui a accès : **Tout le monde**
7. **Déployer**, puis copie l'**URL de l'application Web** (elle finit par `/exec`).

### 2. Relier le site au script

Dans ce dépôt, ouvre `config.js`, clique sur le crayon, remplace `COLLE_ICI_L_ADRESSE_DU_SCRIPT` par l'URL copiée, puis « Commit changes ».

### 3. Mettre le site en ligne

Dans le dépôt GitHub : **Settings › Pages** › Source : **Deploy from a branch** › Branch : **main** / **(root)** › Save.
Au bout d'une minute, le site est en ligne :

- Réservation : `https://admin-at.github.io/vitaform-reservation/`
- Espace coach : `https://admin-at.github.io/vitaform-reservation/admin.html`

## Si tu modifies le script plus tard

Après chaque changement dans Apps Script : **Déployer › Gérer les déploiements** › crayon › Version : **Nouvelle version** › Déployer. L'URL ne change pas.

## Bon à savoir

- Les données sont dans les onglets `Seances` et `Reservations` du Google Sheets. Tu peux les lire ou les corriger à la main.
- Le téléphone des participants n'est visible que dans l'espace coach, jamais sur la page publique.
- Un participant retrouve ses réservations sur le téléphone avec lequel il a réservé, et peut les annuler jusqu'à 2 h avant.
- Deux personnes ne peuvent pas prendre la dernière place en même temps : le script traite les réservations une par une.
