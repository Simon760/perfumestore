// Fabrique un lien d'import : ouvert par l'admin, il préremplit « Importer une liste »
// et/ou la grille de livraison. La liste voyage dans la fin de l'adresse (après « # »),
// que le navigateur n'envoie à aucun serveur ; rien n'est enregistré sans le bouton de l'admin.
//
//   node scripts/lien-import.mjs --site https://<compte>.github.io/<dépôt>/ --liste liste.txt
//   node scripts/lien-import.mjs --site https://… --livraison grille.txt
//
// Les fichiers de prix restent hors du dépôt : seul le lien, donné à l'admin, les porte.
// Demande Node 22.18 ou plus récent (lecture directe des fichiers TypeScript).
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { dropLink } from '../shared/dropLink.ts';

const { values } = parseArgs({
  options: {
    site: { type: 'string' },
    liste: { type: 'string' },
    livraison: { type: 'string' },
  },
});

if (!values.site || (!values.liste && !values.livraison)) {
  console.error('Usage : node scripts/lien-import.mjs --site <adresse du site> [--liste <fichier>] [--livraison <fichier>]');
  process.exit(1);
}

const texts = {};
if (values.liste) texts.liste = readFileSync(values.liste, 'utf8');
if (values.livraison) texts.livraison = readFileSync(values.livraison, 'utf8');

const admin = new URL('admin', values.site.endsWith('/') ? values.site : `${values.site}/`);
console.log(await dropLink(admin.href, texts));
