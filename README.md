# perfumestore

Catalogue de parfums pour grossistes, revendeurs et clients retail. Les prix sont
enregistrés en AED et s'affichent partout en euros, au taux EUR/AED du moment.

> **État du projet.** Cette base a été construite à partir de la section
> « Devises et taux de change en direct » du cahier des charges, puis des statuts
> de compte et des codes d'invitation. Le reste (mise en page, fiche produit) est
> un socle minimal, à ajuster quand le reste du cahier des charges sera connu.

## Qui voit quoi

| Statut | Comment on l'obtient | Ce qu'il voit |
| --- | --- | --- |
| Retail | rien à faire : il suffit d'ouvrir le site, sans compte | notre prix, le prix officiel de la marque et ce qu'il économise |
| Revendeur | un code d'invitation, saisi à la création du compte | son prix, le prix de revente conseillé, sa marge, les écarts avec le prix officiel |
| Grossiste | un code d'invitation, saisi à la création du compte | son prix, le prix revendeur, le prix de revente conseillé, sa marge dans les deux cas et celle de ses revendeurs |
| Admin | un seul compte, le vôtre, réglé sur le site Firebase | tout : le coût fournisseur, sa marge sur chaque vente, celle de ses clients, le coût et la marge de la livraison |

Chacun a sa vue, et ne reçoit que les chiffres de son niveau : un revendeur ne
lit ni le prix grossiste ni le coût fournisseur, un grossiste ne lit pas le coût
fournisseur, personne d'autre que l'admin ne lit ce que facture le transporteur.

**Codes d'invitation.** L'admin les crée dans la rubrique « Codes d'invitation » :
un statut (revendeur ou grossiste), un nom pour s'y retrouver, et le site donne un
code du type `K7M2P-9XQ4T` ainsi qu'un lien à envoyer. La personne ouvre le lien
(le code est déjà rempli) ou tape le code dans le formulaire de création de
compte : son compte a tout de suite le bon statut. Un code sert à autant de
comptes qu'on veut, jusqu'à ce que l'admin le désactive ou le supprime ; l'admin
voit combien de comptes l'ont utilisé. Un compte déjà créé peut saisir un code
plus tard, page « Mon compte ». Un code inconnu ou désactivé est refusé avant la
création du compte.

Le statut admin ne se donne ni par code ni depuis le site : les règles Firestore
le refusent. Dans la rubrique « Comptes », l'admin peut passer un compte de retail
à revendeur ou grossiste et inversement.

## Comment marchent les prix

| Prix | Saisi en | Enregistré en | Affiché |
| --- | --- | --- | --- |
| Prix fournisseur | AED | AED | en EUR, à l'admin seulement |
| Prix grossiste (facultatif) | EUR | AED | en EUR, à l'admin et aux grossistes |
| Prix revendeur | EUR | AED | en EUR, à l'admin, aux revendeurs et aux grossistes |
| Prix de revente conseillé | EUR | AED | en EUR, à tout le monde : c'est « Notre prix » pour un client sans compte |
| Prix officiel de la marque | EUR | EUR | tel quel, à tout le monde |

Dans la fiche d'un produit, l'admin tape ses prix de vente en euros entiers. Le
site les convertit en AED au taux appliqué du moment, de façon que le prix
s'affiche exactement au montant tapé, puis les laisse suivre le taux comme le
reste : si le taux bouge, un prix affiché peut bouger de quelques euros. Un prix
que l'on ne modifie pas garde son montant en AED au dirham près. Sans taux
disponible, les prix de vente ne se modifient pas ; le reste de la fiche, si.

Le prix de revente conseillé est celui que le site affiche au client final : un
revendeur qui le pratique vend au même prix que la boutique. À côté, le prix
officiel de la marque sert de repère, avec l'écart entre les deux (« −28 €
(−21 %) »).

Qui gagne quoi, en euros affichés :

```
votre marge sur un grossiste  = prix grossiste − coût fournisseur
votre marge sur un revendeur  = prix revendeur − coût fournisseur
votre marge en vente directe  = prix de revente conseillé − coût fournisseur
marge du grossiste            = prix revendeur − prix grossiste
marge du revendeur            = prix de revente conseillé − prix revendeur
```

Sans prix grossiste, un grossiste paie le prix revendeur. Avec, sa fiche montre
aussi le prix revendeur, celui auquel il peut revendre à ses propres revendeurs.

Aucun montant en AED ne s'affiche, ni sur la boutique, ni dans le message de
commande, ni dans le tableau de l'admin : le seul que l'on voit est le prix
fournisseur, dans son champ du formulaire « Modifier ». Aucun montant en
dollars nulle part.

```
taux appliqué = taux EUR/AED du marché × (1 − marge de sécurité)
prix en EUR   = prix en AED ÷ taux appliqué, arrondi à l'euro supérieur
```

88,98 € s'affiche 89 € ; 88,01 € aussi ; 88,00 € reste 88 €. La marge de sécurité
(0 % par défaut) se règle dans l'admin. Le panier additionne les prix unitaires
affichés : le total est toujours la somme de ce que le client voit. Dans l'admin,
la marge est la différence entre les deux montants affichés (prix de vente et
prix fournisseur, tous deux à l'euro supérieur).

### Pas de serveur, et les AED ne quittent pas l'admin

Le site est un ensemble de fichiers statiques ; Firebase ne fait que stocker les
données et gérer les comptes. Il n'y a aucune fonction côté serveur : le plan
gratuit de Firebase (Spark) suffit.

La conversion est faite par le tableau de bord de l'admin, dans son navigateur.
Les prix enregistrés en AED sont rangés dans un document que seul l'admin peut lire
(`private/prices`). Le tableau de bord les convertit et publie trois listes de
prix en euros : `storefront/public` (prix de revente conseillé, lisible par tous),
`storefront/reseller` (prix revendeur et revente conseillée, lisible par les
revendeurs) et `storefront/wholesaler` (prix grossiste, prix revendeur et
revente conseillée, lisible par les grossistes). Chaque compte ne lit que la
liste de son statut. Le navigateur d'un client ne reçoit donc jamais un montant en AED,
ni le prix fournisseur, ni la marge de sécurité, et n'appelle jamais un service
de taux. Les règles Firestore refusent toute écriture de ces listes par un autre
compte que l'admin, et tout champ de prix dans une fiche produit publique.

Le taux utilisé, lui, est annoncé au client (c'est demandé dans le message de
commande) : qui multiplie un prix en euros par ce taux retrouve un ordre de
grandeur du prix en AED, à l'arrondi près.

## Le taux EUR/AED

C'est le tableau de bord de l'admin qui relève le taux (`src/data/pricing.tsx`) :
à son ouverture, puis à l'intervalle réglé (2 minutes par défaut) tant qu'il
reste ouvert sur un appareil, et à la demande avec le bouton « Actualiser ». Il
écrit le résultat dans Firestore, document `fx/current` : valeur (`rate`),
horodatage de la cotation (`asOf`), source (`source`), plus l'heure de la
dernière tentative et la dernière erreur. Il republie aussitôt les prix en euros
quand quelque chose change : nouveau taux, prix ou réglage modifié.

**Tableau de bord fermé, le taux ne bouge plus.** La boutique garde ses derniers
prix et sa mention donne le jour et l'heure du taux. Au retour de l'admin, le
taux est relevé tout de suite. Pour un taux qui suit le marché en continu sans
personne devant l'écran, il faut une tâche planifiée : Cloud Functions (plan
Blaze de Firebase) ou un service équivalent.

**La clé Twelve Data** se saisit dans l'admin, rubrique Réglages. Elle est
rangée dans `private/keys`, un document que seuls les comptes admin peuvent
lire : elle n'est ni dans le dépôt, ni dans le code envoyé aux navigateurs, ni
lisible par un client. Elle part seulement du navigateur de l'admin vers Twelve
Data.

1. **Twelve Data**, paire EUR/AED (`/exchange_rate`, 1 crédit par appel).
2. **Secours** si Twelve Data ne répond pas : taux de référence EUR/USD de la
   Banque centrale européenne, lu chez [Frankfurter](https://frankfurter.dev/)
   (sans clé), × 3,6725, l'AED étant arrimé au dollar. C'est un taux publié une
   fois par jour ouvré, vers 16 h à Paris, donc moins frais ; il n'est
   réinterrogé qu'une fois par demi-heure.
3. **Si tout échoue**, le dernier taux connu reste en place avec son heure, et
   l'erreur s'affiche dans l'admin. Une nouvelle tentative part à la minute
   suivante, ou tout de suite avec « Actualiser ».

Garde-fous : un taux hors de toute vraisemblance est refusé, et un écart de plus
de 5 % avec le dernier taux n'est accepté que si les deux sources concordent.

**Week-end.** Le marché ferme le vendredi à 17 h (New York) et rouvre le dimanche
à 17 h. Pendant ce temps le taux ne bouge pas : le tableau de bord ne vérifie
plus qu'une fois par heure et l'admin affiche « Marché fermé », sans alerte. Même chose le
25 décembre et le 1er janvier.

**Alerte.** En semaine, l'admin affiche une alerte si le taux a plus de
30 minutes. Le temps de fermeture du week-end ne compte pas. À l'ouverture du
tableau de bord, un taux ancien est d'abord relevé : l'alerte n'apparaît que si
ce relevé n'a rien donné.

### Côté boutique

- Chaque montant porte son libellé, et chaque statut a sa fiche :
  - sans compte : « Notre prix », « Prix officiel », « Vous économisez » ;
  - revendeur : « Votre prix revendeur », un encadré « Prix de revente
    conseillé » / « Votre marge », puis, par rapport au prix officiel, l'écart du
    prix conseillé et celui de son prix ;
  - grossiste qui a son propre prix : « Votre prix grossiste », un encadré « Si
    vous vendez à un revendeur » (prix revendeur, sa marge, la marge du
    revendeur), un encadré « Si vous vendez en direct » (prix de revente
    conseillé, sa marge), puis les écarts avec le prix officiel.
- Un compte connecté trouve son statut, le champ pour saisir un code
  d'invitation et la déconnexion sur la page « Mon compte ». L'admin choisit en
  haut du catalogue de voir la boutique comme un client retail, un revendeur ou
  un grossiste.
- Le panier liste les parfums avec le prix à l'unité, la quantité (boutons − et
  + ou saisie directe) et le total de la ligne. Le récapitulatif donne le pays de
  livraison, le total des parfums, la livraison estimée, le total avec
  livraison, la marge du revendeur (hors livraison), le bouton WhatsApp et la
  phrase « Prix indicatifs, confirmés à la commande. » Sur téléphone, tout
  s'empile sans défilement horizontal.
- Catalogue et panier portent la mention « Prix indexés sur le taux EUR/AED, mis
  à jour à HH:MM » (avec le jour si le taux date d'un autre jour). Un clic
  l'explique en deux phrases et cite la source du taux.
- Les prix sont relus toutes les 60 secondes tant que l'onglet est visible. Seul
  le texte des prix change : pas de rechargement, pas d'état intermédiaire.
- Le panier et les marges du revendeur (prix de revente conseillé − prix
  revendeur) se recalculent avec les prix du moment.
- Le message WhatsApp reprend le détail, le total des parfums, la livraison
  estimée (pays, poids du colis), le total avec livraison, le taux utilisé, son
  heure avec le fuseau, et « Prix indicatifs, confirmés à la commande. »
- Si le taux ne peut plus être mis à jour, la boutique garde ses derniers prix et
  la mention donne l'heure du dernier taux connu.

### Côté admin

Bandeau toujours visible : taux du marché et taux appliqué (« 1 € = … AED »),
heure et source du relevé, état, bouton « Actualiser ». Tableau des produits, tout en euros et en
direct, par familles de colonnes : achat (coût fournisseur), vente à un
grossiste, vente à un revendeur (pour chacune : le prix, votre marge, la marge
du client), vente directe (prix de revente conseillé, votre marge) et repère
(prix officiel, écart du prix conseillé). Sur téléphone, chaque produit devient
une fiche, une ligne par façon de vendre. Le formulaire d'un produit prend le
prix fournisseur en AED, avec son équivalent en euros à côté, et les prix de
vente directement en euros ; « Qui gagne quoi » se recalcule pendant la saisie. Rubriques suivantes : livraison, réglages (marge
de sécurité, intervalle de mise à jour, clé Twelve Data, numéro WhatsApp), codes
d'invitation, comptes.

**Importer une liste.** Le bouton « Importer une liste » ajoute ou met à jour
plusieurs produits d'un coup. On colle une ligne par parfum, les colonnes
séparées par un point-virgule (ou une tabulation, comme en copiant depuis un
tableur) :

```
Marque ; Nom ; Contenance ; Achat ; Grossiste ; Revendeur ; Revente conseillée ; Prix officiel
Maison Lune ; Oud Royal ; 100 ; 260 ; ; 90€ ; 110€ ; 135
```

Les quatre prix (achat, grossiste, revendeur, revente conseillée) sont en AED.
Écrit avec « € », un prix est converti en AED au taux appliqué du moment, de
façon à s'afficher exactement à ce prix en euros ; il suit ensuite le taux comme
les autres. La colonne grossiste peut rester vide. La dernière colonne, le prix
officiel, est toujours en euros. L'admin montre un aperçu en euros avant d'importer et signale
les lignes à corriger avec leur numéro ; rien n'est enregistré tant qu'il en
reste. Un parfum déjà au catalogue (même marque, même nom, même contenance) est
mis à jour, pas ajouté une deuxième fois. La liste ne vit que dans Firestore :
aucun prix fournisseur n'est dans le dépôt ni dans le code du site.

**Livraison.** Dans la rubrique « Livraison », on colle la grille du
transporteur, une ligne par règle, les colonnes séparées par un point-virgule
dans l'ordre France ; Zone 1 ; Zone 2 ; Zone 3 :

```
marge ; 15
1 ; 20 ; 23 ; 26 ; 28
2 ; 24 ; 27 ; 30 ; 32
6-30 ; 6 ; 6,5 ; 6,5 ; 6,5
carton ; 8
info ; Livraison à domicile en 4 à 6 jours ouvrés
```

`marge` est votre marge sur la livraison, en % ; une ligne « poids ; quatre
prix » donne le prix d'un colis jusqu'à ce poids ; une ligne « 6-30 » donne un
prix au kilo pour cette tranche ; `carton` est le supplément par envoi facturé
au kilo ; `info` est la phrase affichée dans le panier. L'admin montre aussitôt
les tarifs que verront les clients, marge comprise (un prix au colis est arrondi
à l'euro supérieur), avec le coût dessous. La grille et la marge restent dans
`private/shipping`, lisible par l'admin seul ; la boutique ne reçoit que les
tarifs finaux, publiés avec les listes de prix. Comme pour les prix, ces chiffres
ne sont ni dans le dépôt ni dans le code du site. Les pays de chaque zone sont
dans `shared/shipping.ts`.

**Lien d'import.** Pour éviter le copier-coller, surtout sur un téléphone, une
liste de parfums ou une grille de livraison peut arriver par un lien. On le
fabrique à partir d'un fichier texte au format ci-dessus :

```
node scripts/lien-import.mjs --site https://<compte>.github.io/<dépôt>/ --liste liste.txt
node scripts/lien-import.mjs --site https://<compte>.github.io/<dépôt>/ --livraison grille.txt
```

Le script affiche une adresse du type `…/admin#liste=…` (les deux options
peuvent se combiner dans un seul lien). L'admin l'ouvre : l'écran « Importer une
liste » ou la grille de livraison est déjà rempli, avec le résumé et le bouton en
haut. **Rien n'est enregistré sans ce bouton** : le lien ne fait que remplir
l'écran, comme un collage. S'il n'est pas connecté, l'admin passe par la page de
connexion et retrouve sa liste ensuite ; un compte qui n'est pas admin ne voit
rien.

La liste voyage dans la fin de l'adresse, après « # ». Le navigateur n'envoie
jamais cette partie au serveur, et le site la retire de la barre d'adresse dès
l'ouverture : la liste ne quitte pas le navigateur de l'admin. Les fichiers de
prix restent hors du dépôt ; seul le lien, remis à l'admin, les porte. Le lien
n'est pas un secret d'accès, mais il contient les prix : il se donne à l'admin
et à personne d'autre.

Dans le panier, le client choisit son pays. Le poids du colis est estimé d'après
les contenances (environ 500 g pour un flacon de 100 ml, emballage compris, plus
150 g de carton) et arrondi au kilo supérieur ; la livraison s'affiche donc
« estimée ». Au-delà de la grille, elle est annoncée « sur devis ».

Une modification de prix ou de réglage se voit tout de suite dans l'admin et
elle est publiée aussitôt ; elle arrive sur la page d'un client à sa relecture
suivante, soit en une minute au plus.

## Twelve Data : quotas et conditions (vérifié le 19/12/2026)

- Plan gratuit « Basic » : 8 crédits par minute, **800 par jour** (remise à zéro
  à minuit UTC), forex en temps réel inclus. À 2 minutes, un tableau de bord
  ouvert toute la journée fait 720 appels : ça passe. À 1 minute (1 440 appels),
  il faut un plan payant, qui n'a plus de plafond quotidien. Une clé partagée
  avec un autre projet partage aussi ce quota.
- **Licence : le plan gratuit n'est pas prévu pour cet usage.** La page de tarifs
  le décrit comme réservé à un « usage interne sans affichage », et la page
  entreprises comme « non licencié pour un usage commercial ». Les plans payants
  individuels (Grow, dès 29 $/mois) sont eux aussi limités à l'usage personnel ou
  interne. L'affichage à des clients relève des plans entreprise (Venture ; un
  article d'aide parle de 149 $/mois, prix à confirmer). Twelve Data demande
  aussi d'être cité quand des données dérivées sont affichées publiquement ; la
  mention du catalogue le fait déjà.
- Ces points viennent des pages de tarifs et d'aide de Twelve Data lues par
  recherche web. Avant la mise en ligne, le plus sûr est de poser la question à
  leur support en décrivant l'usage : un taux relevé par votre seul tableau de
  bord, qui sert à convertir vos propres prix.

Sources : [tarifs individuels](https://twelvedata.com/pricing),
[tarifs entreprises](https://twelvedata.com/pricing-business),
[crédits](https://support.twelvedata.com/en/articles/5615854-credits),
[usage commercial et personnel](https://support.twelvedata.com/en/articles/5332349-commercial-and-personal-usage),
[règles d'attribution](https://support.twelvedata.com/en/articles/12647398-attribution-guidelines-for-using-twelve-data).

**Sans Twelve Data.** En laissant le champ de la clé vide, le site tourne sur la
seule source de secours : gratuit, sans clé, mais un seul taux par jour ouvré.
L'alerte des 30 minutes sera alors allumée en permanence en semaine ; il faudra
l'adapter si vous retenez ce choix.

## Mise en route

Il faut un projet Firebase, plan gratuit (Spark), avec Firestore et
Authentication (e-mail et mot de passe).

### Mise en ligne par GitHub Pages

GitHub publie le site à chaque modification de la branche `main`
(`.github/workflows/pages.yml`) : tests, construction, puis mise en ligne à
l'adresse `https://<compte>.github.io/<dépôt>/`. Rien à installer. À faire une
fois :

1. **Activer Pages.** Dans le dépôt : Settings > Pages > Build and deployment >
   Source : « GitHub Actions ».
2. **Brancher Firebase.** Remplir `.env.production` avec les quatre valeurs de la
   console Firebase (Paramètres du projet > Vos applications). Elles ne sont pas
   secrètes : elles partent de toute façon dans le code envoyé aux navigateurs.
   Tant qu'elles manquent, la mise en ligne s'arrête avec un message qui le dit.
3. **Publier les règles de sécurité.** Console Firebase > Firestore > Règles :
   coller le contenu de `firestore.rules`, puis « Publier ». GitHub Pages ne
   publie que le site : c'est à refaire quand ce fichier change. Depuis un
   ordinateur, la commande équivalente :

```bash
npx firebase deploy --only firestore:rules
```

Une demande de fusion vers `main` lance les tests et la construction, sans mise
en ligne.

GitHub Pages n'a pas de règle de réécriture : la construction copie donc la page
du site sous `panier.html`, `connexion.html`, `compte.html` et `admin.html`, pour que ces
adresses répondent quand on les ouvre directement, et sous `404.html` pour toute
autre adresse. Une page ajoutée dans `src/App.tsx` s'ajoute aussi à cette liste,
dans le fichier de publication.

**Nom de domaine à soi.** Le déclarer dans Settings > Pages, puis créer la
variable de dépôt `SITE_BASE` avec la valeur `/` (Settings > Secrets and
variables > Actions > Variables) : le site n'est plus rangé sous `/<dépôt>/`.

### Autre possibilité : Firebase Hosting

Avec Node 22.12 ou plus récent, depuis un ordinateur :

```bash
npm install
```

```bash
npx firebase login
```

```bash
npx firebase use --add
```

`.env.production` rempli comme ci-dessus, cette commande déploie le site et les
règles :

```bash
npm run deploy
```

### Après la première mise en ligne

**Premier admin.** Créez votre compte sur le site (page Connexion), puis, dans la
console Firebase, ouvrez Firestore, document `users/<votre uid>`, et passez le
champ `role` à `admin`. C'est la seule façon de créer un admin. Les statuts
revendeur et grossiste se donnent ensuite par code d'invitation, ou à la main
dans l'admin, rubrique Comptes.

**Premier taux.** Ouvrez l'admin : le tableau de bord relève le taux et publie
les prix. Collez votre clé Twelve Data dans les Réglages pour le taux en direct.

**Quand les règles changent.** Publiez d'abord `firestore.rules` (site Firebase,
Firestore, onglet Règles), puis le site : les nouvelles règles acceptent l'ancien
site, l'inverse n'est pas vrai. Si l'ordre est inversé, le tableau de bord
continue de relever le taux et de publier ce que les anciennes règles acceptent,
et affiche « La base de données refuse une partie des prix : ses règles de
sécurité ne sont pas à jour. »

**Volumes gratuits de Firestore** (50 000 lectures et 20 000 écritures par jour,
à vérifier sur la page de tarifs de Firebase) : un relevé écrit quatre documents
(le taux et les trois listes de prix), soit environ 2 900 écritures pour un
tableau de bord ouvert 24 h à 2 minutes ; chaque page de boutique ouverte relit
un document par minute.

## Travailler en local

Il faut Node 22.12 ou plus récent, et Java 25 ou plus récent pour l'émulateur
Firebase.

```bash
npm install
```

```bash
npm run emulators
```

Dans un deuxième terminal, les données de démonstration (comptes
`admin@demo.test`, `grossiste@demo.test` et `revendeur@demo.test`, mot de passe
`demo1234` ; codes d'invitation `REVEN-DEUR2` et `GRSSS-STE22`) :

```bash
npm run seed
```

Dans un troisième, le site :

```bash
VITE_USE_EMULATORS=1 npm run dev
```

Le script de démonstration écrit un taux de départ et les prix en euros qui vont
avec. Ensuite, comme en ligne, c'est l'admin ouvert dans le navigateur qui relève
le taux et republie les prix. Sans clé Twelve Data, il se rabat sur la source de
secours.

## Tests

```bash
npm test
```

```bash
npm run test:rules
```

`npm test` couvre la conversion et l'arrondi à l'euro supérieur, les marges, le
panier, le message WhatsApp, les listes de prix publiées (aucun montant en AED
n'en sort), les statuts et les codes d'invitation, l'import d'une liste, les
horaires de marché, l'alerte des 30 minutes, les deux sources et la logique de
secours. `npm run test:rules` vérifie les règles Firestore sur l'émulateur :
seul l'admin enregistre le taux et publie les prix, seul l'admin lit les prix
enregistrés en AED, la clé Twelve Data, le taux de marché et les réglages ; chaque
statut ne lit que sa liste de prix ; un compte ne prend un statut qu'avec un
code actif qui donne ce statut, et jamais celui d'admin.

## Organisation

| Dossier | Contenu |
| --- | --- |
| `shared/` | Calculs purs : conversion, marges et écarts, listes de prix, livraison, statuts et codes d'invitation, sources du taux, logique de relevé et de publication, horaires de marché, message WhatsApp, lien d'import |
| `src/` | Le site : catalogue, panier, connexion, compte, admin (qui relève le taux et publie les prix) |
| `firestore.rules` | Qui lit et écrit quoi |
| `scripts/` | Données de démonstration pour l'émulateur, vérification de la configuration avant mise en ligne, fabrication d'un lien d'import |
| `.github/workflows/pages.yml` | Publication du site sur GitHub Pages |

Données Firestore :

| Document | Contenu | Lu par | Écrit par |
| --- | --- | --- | --- |
| `storefront/public` | Prix de revente conseillé en euros, taux utilisé, son heure, numéro WhatsApp, tarifs de livraison | tous | l'admin |
| `storefront/reseller` | Prix revendeur en euros, revente conseillée, tarifs de livraison | revendeurs, admin | l'admin |
| `storefront/wholesaler` | Prix grossiste et prix revendeur en euros, revente conseillée, tarifs de livraison | grossistes, admin | l'admin |
| `products/{id}` | Fiche publique : marque, nom, contenance, prix officiel en EUR | tous si visible | l'admin |
| `private/prices` | Prix enregistrés en AED (fournisseur, grossiste, revendeur, revente conseillée) | l'admin | l'admin |
| `private/shipping` | Grille du transporteur et marge sur la livraison | l'admin | l'admin |
| `private/keys` | Clé Twelve Data | l'admin | l'admin |
| `fx/current` | Taux de marché, source, horodatages, dernière erreur | l'admin | l'admin |
| `settings/shop` | Marge de sécurité, intervalle, numéro WhatsApp | l'admin | l'admin |
| `invites/{code}` | Code d'invitation : statut donné, nom, actif ou non | qui connaît le code ; la liste, l'admin seul | l'admin |
| `users/{uid}` | Statut (retail, revendeur, grossiste ou admin) et code utilisé | soi-même, l'admin | soi-même à la création et avec un code valide ; l'admin |

Les prix saisis tiennent dans un seul document : le tableau de bord les suit en
direct d'un seul tenant. La limite de taille de Firestore (1 Mo) laisse la place à
plusieurs milliers de produits.
