# perfumestore

Catalogue de parfums pour revendeurs et particuliers. Les prix sont saisis en AED
et affichés en EUR au taux EUR/AED du moment.

> **État du projet.** Cette base a été construite à partir de la seule section
> « Devises et taux de change en direct » du cahier des charges. Tout ce qui ne
> touche pas aux devises (comptes, mise en page, fiche produit) est un socle
> minimal, à ajuster quand le reste du cahier des charges sera connu.

## Comment marchent les prix

| Prix | Saisi en | Vu par |
| --- | --- | --- |
| Prix fournisseur | AED | l'admin seulement |
| Prix revendeur | AED | l'admin, et les revendeurs en EUR |
| Prix particulier | AED | l'admin, et tout le monde en EUR |
| Prix retail officiel | EUR | tout le monde |
| Prix de revente conseillé | EUR | l'admin et les revendeurs |

Aucun montant en dollars nulle part. Côté client, tout est en euros :

```
prix en EUR = prix en AED ÷ taux appliqué
taux appliqué = taux EUR/AED du marché × (1 − marge de sécurité)
```

La marge de sécurité (0 % par défaut) et l'arrondi (au centime ou à l'euro) se
règlent dans l'admin. Le panier additionne les prix unitaires affichés : le total
est toujours la somme de ce que le client voit.

## Le taux EUR/AED

Une tâche planifiée (`functions/src/index.ts`) tourne chaque minute côté serveur.
Elle lit l'intervalle réglé dans l'admin (2 minutes par défaut), interroge la
source si c'est l'heure, et écrit le résultat dans Firestore, document
`fx/current` : valeur (`rate`), horodatage de la cotation (`asOf`), source
(`source`), plus l'heure de la dernière tentative et la dernière erreur.
Le navigateur ne fait que lire ce document. La clé de l'API n'existe que dans
Secret Manager.

1. **Twelve Data**, paire EUR/AED (`/exchange_rate`, 1 crédit par appel).
2. **Secours** si Twelve Data ne répond pas : taux de référence EUR/USD de la
   Banque centrale européenne, lu chez [Frankfurter](https://frankfurter.dev/)
   (sans clé), × 3,6725, l'AED étant arrimé au dollar. C'est un taux publié une
   fois par jour ouvré, vers 16 h à Paris, donc moins frais ; il n'est
   réinterrogé qu'une fois par demi-heure.
3. **Si tout échoue**, le dernier taux connu reste en place avec son heure, et
   l'erreur s'affiche dans l'admin. Une nouvelle tentative part à la minute
   suivante.

Garde-fous : un taux hors de toute vraisemblance est refusé, et un écart de plus
de 5 % avec le dernier taux n'est accepté que si les deux sources concordent.

**Week-end.** Le marché ferme le vendredi à 17 h (New York) et rouvre le dimanche
à 17 h. Pendant ce temps le taux ne bouge pas : la tâche ne vérifie plus qu'une
fois par heure et l'admin affiche « Marché fermé », sans alerte. Même chose le
25 décembre et le 1er janvier.

**Alerte.** En semaine, l'admin affiche une alerte si le taux a plus de
30 minutes. Le temps de fermeture du week-end ne compte pas.

### Côté boutique

- Catalogue et panier portent la mention « Prix indexés sur le taux EUR/AED, mis
  à jour à HH:MM » (avec le jour si le taux date d'un autre jour). Un clic
  l'explique en deux phrases et cite la source du taux.
- Le taux est relu toutes les 60 secondes tant que l'onglet est visible. Seul le
  texte des prix change : pas de rechargement, pas d'état intermédiaire.
- Le panier et les marges du revendeur (revente conseillée − prix revendeur) se
  recalculent au taux courant.
- Le message WhatsApp reprend le détail, le total, le taux utilisé, son heure
  avec le fuseau, et « Prix indicatifs, confirmés à la commande. »

### Côté admin

Bandeau toujours visible : taux du marché, taux appliqué, source, heure, état.
Tableau des produits : prix saisis en AED, équivalent EUR en direct, marges en
AED et en EUR. Réglages : marge de sécurité, arrondi, intervalle de mise à jour,
numéro WhatsApp.

## Twelve Data : quotas et conditions (vérifié le 19/12/2026)

- Plan gratuit « Basic » : 8 crédits par minute, **800 par jour** (remise à zéro
  à minuit UTC), forex en temps réel inclus. À 2 minutes, la tâche fait 720
  appels par jour en semaine : ça passe. À 1 minute (1 440 appels), il faut un
  plan payant, qui n'a plus de plafond quotidien.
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
  leur support en décrivant l'usage : un taux récupéré côté serveur, qui sert à
  convertir vos propres prix.

Sources : [tarifs individuels](https://twelvedata.com/pricing),
[tarifs entreprises](https://twelvedata.com/pricing-business),
[crédits](https://support.twelvedata.com/en/articles/5615854-credits),
[usage commercial et personnel](https://support.twelvedata.com/en/articles/5332349-commercial-and-personal-usage),
[règles d'attribution](https://support.twelvedata.com/en/articles/12647398-attribution-guidelines-for-using-twelve-data).

**Sans Twelve Data.** En donnant la valeur `none` au secret
`TWELVE_DATA_API_KEY`, le site tourne sur la seule source de secours : gratuit,
sans clé, mais un seul taux par jour ouvré. L'alerte des 30 minutes sera alors
allumée en permanence en semaine ; il faudra l'adapter si vous retenez ce choix.

## Mise en route

Il faut Node 22.12 ou plus récent (24 conseillé : c'est la version sur laquelle
tourne la tâche serveur) et un projet Firebase avec Firestore, Authentication
(e-mail et mot de passe) et Hosting. Les tâches planifiées demandent le plan Blaze (paiement à
l'usage) ; une exécution par minute reste dans les volumes gratuits annoncés par
Firebase, à vérifier sur leur page de tarifs.

```bash
npm install
```

```bash
npm --prefix functions install
```

```bash
npx firebase login
```

```bash
npx firebase use --add
```

Copiez `.env.example` en `.env.local` et collez-y la configuration web du projet.
Puis enregistrez la clé Twelve Data côté serveur (ou `none`) :

```bash
npx firebase functions:secrets:set TWELVE_DATA_API_KEY
```

Vérifiez les deux sources depuis votre poste, sans rien écrire :

```bash
TWELVE_DATA_API_KEY=votre_cle npm run fx:check
```

Déployez le site, les règles et la tâche planifiée :

```bash
npm run deploy
```

**Premier admin.** Créez votre compte sur le site (page Connexion), puis, dans la
console Firebase, ouvrez Firestore, document `users/<votre uid>`, et passez le
champ `role` à `admin`. Les autres rôles se donnent ensuite depuis l'admin,
rubrique Comptes.

## Travailler en local

L'émulateur Firebase demande Java 25 ou plus récent.

```bash
npm run emulators
```

Dans un deuxième terminal, les données de démonstration (comptes
`admin@demo.test` et `revendeur@demo.test`, mot de passe `demo1234`) :

```bash
npm run seed
```

Dans un troisième, le site :

```bash
VITE_USE_EMULATORS=1 npm run dev
```

En local, la tâche planifiée ne se déclenche pas toute seule : le script de
démonstration écrit un taux de départ.

## Tests

```bash
npm test
```

```bash
npm run test:rules
```

`npm test` couvre la conversion, les arrondis, les marges, le panier, le message
WhatsApp, les horaires de marché, l'alerte des 30 minutes, les deux sources et la
logique de secours. `npm run test:rules` vérifie les règles Firestore sur
l'émulateur : personne ne peut écrire le taux depuis un navigateur, un visiteur
ne lit pas les prix revendeur, un revendeur ne lit pas les prix fournisseur.

## Organisation

| Dossier | Contenu |
| --- | --- |
| `shared/` | Calculs purs, partagés par le site et la tâche serveur : conversion, marges, horaires de marché, message WhatsApp |
| `functions/` | Tâche planifiée et sources du taux |
| `src/` | Le site : catalogue, panier, connexion, admin |
| `firestore.rules` | Qui lit et écrit quoi |
| `scripts/seed-emulator.mjs` | Données de démonstration pour l'émulateur |

Données Firestore : `fx/current` (taux), `settings/shop` (réglages),
`products/{id}` (fiche publique, prix particulier en AED, retail en EUR),
`resellerPrices/{id}` (prix revendeur en AED, revente conseillée en EUR),
`supplierPrices/{id}` (prix fournisseur en AED), `users/{uid}` (rôle).
