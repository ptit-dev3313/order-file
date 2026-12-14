# Order File

[Télécharger l’installeur Windows x64](https://github.com/ptit-dev3313/order-file/releases/latest/download/Order-File-Setup.exe)

Order File affiche les PDF un par un pour les renommer et les ranger. L’installeur est non signé. Windows peut afficher un avertissement.

1. Ouvre les paramètres et choisis le dossier des PDF et le dossier de sortie.
2. Choisis si tu veux ajouter une date au nom du fichier.
3. Tape un nom dans la recherche. Si le dossier manque, clique sur **Créer**.
4. Clique sur le dossier pour déplacer le PDF. La touche Entrée dans la recherche déplace le PDF si un seul dossier correspond.

Les fichiers et les paramètres restent sur le PC. La version installée contacte GitHub au démarrage puis toutes les six heures pour rechercher une version stable. Le bouton **Vérifier les mises à jour** dans les paramètres lance une recherche immédiate.

La mise à jour se télécharge en arrière-plan. Un bandeau propose **Redémarrer et installer** ou **Plus tard**. Si tu la reportes, tu peux lancer l’installation depuis les paramètres. Fermer l’application ne déclenche pas l’installation.

## Développement sous Windows

Avec Node.js 24 et npm, exécuter les commandes suivantes.

~~~powershell
npm ci
npm run build
npx tsc -b --noEmit
node --test tests/app.cjs
npm run dev
~~~

## Publier une version

Sur la branche principale à jour, avec GitHub CLI connecté au dépôt public, incrémenter la version puis générer les fichiers Windows. Utiliser une version stable et vérifier les tests avant publication.

~~~powershell
npm version patch
npm run dist
node --test tests/app.cjs
$tag = 'v' + (Get-Content package.json -Raw | ConvertFrom-Json).version
git push origin main $tag
gh release create $tag --repo ptit-dev3313/order-file --verify-tag --generate-notes release/Order-File-Setup.exe release/Order-File-Setup.exe.blockmap release/latest.yml
~~~

Les trois fichiers doivent provenir de la même compilation. Seules les versions publiées déclenchent la mise à jour.
