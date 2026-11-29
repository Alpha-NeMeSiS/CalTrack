# graphify en local (carte du code pour Claude Code)

[graphify](https://github.com/Graphify-Labs/graphify) lit le code de CalTrack
et en fait une **carte** : chaque fonction, fichier ou composant est un point,
relié aux autres quand il les appelle ou les importe. Claude Code peut ensuite
interroger cette carte au lieu de fouiller les fichiers un par un.

Exemple : « si je modifie `calculateTargetCalories`, qu'est-ce qui est
touché ? » → graphify répond avec `goals.ts`, `GoalTargetsPreview.tsx`,
`WeeklyTrends.tsx`, `calorieAdjustment.ts` et les tests associés.

C'est un **outil de développement local** : il ne fait pas partie de l'app et
n'est jamais déployé. Le graphe est construit à partir du code seul : aucune
clé d'API, rien ne sort du PC.

## Prérequis

- Docker Desktop installé et **lancé**.
- Claude Code installé sur le PC (le serveur tourne sur `127.0.0.1` : une
  session Claude dans le cloud ne peut pas le joindre).

## Première installation

Toutes les commandes se lancent **à la racine de CalTrack**.

1. Créer le fichier `docker/graphify/.env` (il est ignoré par Git) avec un mot
   de passe inventé :

   ```ini
   GRAPHIFY_API_KEY=remplace-moi-par-une-longue-chaine
   ```

   > **Mot de passe : uniquement des lettres, des chiffres, `-` ou `_`.**
   > Pas de `$`, `!`, `"`, `'` ni d'espace. Docker Compose lit `$abc` dans le
   > `.env` comme une variable (vide) et la supprime du mot de passe : le
   > message `The "abc" variable is not set` le signale. PowerShell fait de
   > même entre guillemets doubles.
   >
   > Ne colle jamais ce mot de passe dans un chat, une issue ou un commit.

   Sous Linux uniquement, ajouter aussi `UID=` et `GID=` (valeurs de `id -u`
   et `id -g`) pour que le graphe soit écrit avec ton utilisateur.

2. Fabriquer la carte (la première fois, Docker construit l'image : quelques
   minutes) :

   ```bash
   docker compose -f docker/graphify/compose.yml run --rm extract
   ```

   Résultat attendu : `wrote /repo/graphify-out/graph.json: ... nodes, ... edges`.

3. Allumer le serveur :

   ```bash
   docker compose -f docker/graphify/compose.yml up -d mcp
   ```

4. Brancher Claude Code (remplacer `TA_CLE` par le mot de passe du `.env`).
   Garder les **apostrophes** `'...'` : PowerShell ne touche pas à leur
   contenu.

   ```bash
   claude mcp add --transport http graphify http://127.0.0.1:8080/mcp --header 'x-api-key: TA_CLE'
   ```

   Vérifier avec `claude mcp list` : `graphify` doit apparaître comme connecté.

## Changer le mot de passe

1. Modifier `docker/graphify/.env`.
2. Redémarrer le serveur (il relit le `.env`) :

   ```bash
   docker compose -f docker/graphify/compose.yml up -d mcp
   ```

3. Remplacer la connexion dans Claude Code :

   ```bash
   claude mcp remove graphify
   ```

   puis relancer la commande `claude mcp add` de l'étape 4.

## Au quotidien

- Après des changements de code, relancer l'étape 2. Le serveur recharge la
  carte tout seul.
- Ou laisser les hooks Git le faire tout seuls (voir ci-dessous).
- Arrêter le serveur :

  ```bash
  docker compose -f docker/graphify/compose.yml down
  ```

- Sous Windows, pour rendre la RAM : quitter Docker Desktop (icône baleine →
  Quit), puis `wsl --shutdown` dans PowerShell.

## Mise à jour automatique (hooks Git, optionnel)

Les hooks relancent l'extraction **en arrière-plan** :

- après chaque commit ;
- après un `git pull` ou un merge ;
- après un changement de branche.

Git rend la main tout de suite. Si Docker n'est pas lancé, les hooks ne font
rien. Le résultat de la dernière mise à jour est dans `graphify-out/hook.log`.

Une seule mise à jour tourne à la fois : un hook ne lance rien si un conteneur
`extract` est déjà en marche. Si tu fermes le terminal pendant une mise à jour,
Windows coupe le script avant qu'il retire son verrou (`graphify-out/.hook.lock`).
Le hook suivant retire ce verrou tout seul : aucune extraction en marche, et un
verrou de plus d'une minute.

Installation, une fois, à la racine de CalTrack (PowerShell) :

```bash
Copy-Item docker/graphify/hooks/post-* .git/hooks/
```

Sous Linux ou macOS : `cp docker/graphify/hooks/post-* .git/hooks/`.

Désinstallation :

```bash
Remove-Item .git/hooks/post-commit, .git/hooks/post-merge, .git/hooks/post-checkout
```

Les hooks ne sont pas actifs tant qu'on ne les a pas copiés : Git n'exécute
jamais un hook venu du dépôt de lui-même.

## Outils donnés à Claude

`query_graph` (question en langage naturel), `affected` (ce qui casse si on
modifie quelque chose), `shortest_path`, `get_node`, `get_neighbors`,
`god_nodes`, `graph_stats`…

## Réglages

- Version de graphify : branche `v8` du dépôt officiel (argument
  `GRAPHIFY_REF` du `Dockerfile`).
- Le port n'est ouvert que sur `127.0.0.1` et demande la clé `x-api-key`.
