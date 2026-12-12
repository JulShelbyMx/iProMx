# iProMx — site statique (Netlify)

## Versionnage des ressources
- Les pages et scripts référencent les ressources locales sans `?v=` manuel.
- Au déploiement (`npm run build`), chaque `.js`/`.css` public reçoit `?v=<hash de son contenu minifié>`.
- Chargements dynamiques : `IPX.asset('/x.js')`, `IPX.script('/x.js')`, `IPX.sequence([...])` (ordre = ordre d'exécution).
- Le manifeste est injecté dans le `<head>` de chaque page. Les onglets ouverts vérifient périodiquement `/build-info.json` pour signaler une nouvelle version.
- Pour invalider toutes les ressources, changer `salt` dans `versioning.json` (ou `IPX_SALT` dans l'environnement Netlify).
- **Les fichiers publics sont sur liste blanche** dans `scripts/build.mjs`. Pour publier un nouvel asset, l'ajouter explicitement à `PUBLIC_FILES`; les fichiers serveur, tests, secrets et configuration ne sont jamais copiés automatiquement.

## Sécurité et limites
- Les trois limites (inscriptions, mot de passe développeur, IA) utilisent le même helper transactionnel Firestore. Un document absent est créé avec `count: 1`; les transactions ne font plus `update()` sur un document inexistant.
- Si Firestore est indisponible, les contrôles sensibles échouent volontairement en `503` plutôt que de laisser passer les requêtes. Le formulaire d'inscription respecte aussi ce refus.
- La recherche construit ses résultats avec des nœuds DOM et `textContent`, sans injecter les termes saisis dans `innerHTML` ou des gestionnaires `onclick`.
- La vérification d'une nouvelle version se répète toutes les cinq minutes lorsque la page reste ouverte.

## Commandes
| Commande | Fonction |
|---|---|
| `npm ci` | Installe les dépendances exactes du lockfile |
| `npm run build` | Génère `dist/` (publié par Netlify) |
| `npm test` | Build + contrôles statiques + tests du rate limiter Firestore simulé |
| `npm run dev` | Build sans hash/minification + serveur local sur `:8888` |

Le serveur local renvoie désormais `404` pour une ressource absente au lieu de la remplacer silencieusement par `index.html`.

Seul `dist/` est publié. Les fonctions Netlify restent dans `netlify/functions/` et ne sont pas exposées comme fichiers statiques.

Variables d'environnement Netlify utilisées : `FIREBASE_*`, `FIREBASE_ADMIN_KEY`, `GROQ_API_KEY`, `OPENROUTER_API_KEY`, `DEV_MODE_PASSWORD`, `TWITCH_*`.

La fonction planifiée `keepalive` est configurée toutes les deux heures (`0 */2 * * *`, UTC).
