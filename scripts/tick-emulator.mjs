// Fait tourner une fois la tâche planifiée dans l'émulateur.
// En production, Cloud Scheduler la lance chaque minute ; l'émulateur, lui, ne la lance jamais seul.
import { pathToFileURL } from 'node:url';

const URL_TICK =
  'http://127.0.0.1:5001/functions/projects/demo-perfumestore/triggers/europe-west1-updateFxRate-0';

export async function tick() {
  try {
    const response = await fetch(URL_TICK, { method: 'POST', signal: AbortSignal.timeout(45_000) });
    if (!response.ok) throw new Error(`réponse ${response.status}`);
    console.log('Tâche serveur exécutée : taux vérifié, prix en euros publiés.');
    return true;
  } catch (err) {
    console.error(
      `La tâche serveur n'a pas pu être lancée (${err.message}). ` +
        'Vérifiez que « npm run emulators » tourne, puis lancez « npm run tick ».',
    );
    return false;
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = (await tick()) ? 0 : 1;
}
