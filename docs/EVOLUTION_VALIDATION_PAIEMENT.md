# Heures et paiement effectué — candidate 3.6

## État au 5 décembre 2026

Le parcours est **implémenté dans cette branche et testé localement**. Il n’est **pas publié sur le portail du club** et n’a pas encore fait l’objet d’une recette Google ou d’une acceptation par Jean-Louis. Cette page remplace la spécification initiale qui décrivait encore un travail à réaliser.

Le bouton **« Confirmer les heures et le paiement effectué »** valide les prestations et enregistre un règlement déjà réalisé à l’extérieur du site. Il ne fait aucun virement. Le dossier, le suivi et le décompte reprennent automatiquement les mêmes données ; aucun deuxième encodage du montant n’est nécessaire.

## Parcours utilisateur

1. Ouvrir **Heures et paiements**, choisir le mois et une personne.
2. Consulter ses plages et les écarts. La direction peut **Corriger moi-même**, ou **Demander une correction** au moniteur. Une correction directe conserve son auteur, son motif et l’envoi initial du moniteur.
3. Vérifier le net, le montant déjà payé et le solde. Le montant proposé est le **solde**, en lecture seule. Le choix explicite « paiement partiel » permet de préciser un montant inférieur.
4. Renseigner la date réelle, le mode et éventuellement la référence. Cocher que le paiement a déjà eu lieu, puis confirmer une seule fois.
5. Consulter l’état du PDF et des deux courriels au même endroit. Le bouton **Actualiser** recharge les états. La préparation des documents est différée.

Exemple fictif : net de 240 €, acompte déjà enregistré de 100 €, solde de 140 €. La confirmation ajoute **140 €**, pas 240 €. Si les 240 € étaient déjà enregistrés, une confirmation à zéro ajoute uniquement la décision et son relevé, sans nouvelle écriture de paiement.

La liste conserve le filtre existant : heures déclarées, heures attendues d’une personne active ou remplacement du mois. Ce nombre n’est ni le nombre de connexions actuelles ni une preuve de présence physique.

## Cohérence financière

- `SETTLEMENTS` conserve chaque confirmation, son empreinte et son instantané de calcul.
- `PAYMENTS` conserve les nouveaux paiements en centimes ; les anciens `PAIEMENTS` restent lisibles. Les vues réunissent ces deux registres sans recopier les nouvelles écritures dans l’ancien classeur.
- `PDFJOBS` conserve les travaux documentaires, leur état et les destinataires autorisés.
- L’approbation, le paiement éventuel, la confirmation et la tâche PDF sont écrits par **un seul `pCommit_`**, avec historique et audit.
- Une requête identique retrouve son résultat. Un contenu différent avec le même identifiant est refusé. Une révision ou une base financière modifiée impose une nouvelle prévisualisation.
- Le navigateur garde la référence d’une confirmation incertaine pendant la session. Une vérification sous verrou retrouve le résultat ou confirme son absence avant une nouvelle saisie.
- Les décomptes des mois migrés utilisent les heures et tarifs validés. Avant validation, le montant définitif reste indisponible. Le statut du suivi mensuel provient de la fiche du portail.
- Les chemins historiques de saisie de paiement et de clôture sont bloqués côté serveur pour les mois migrés. Les dossiers ouvrent la nouvelle page. Une clôture historique existante doit être rapprochée et rouverte avant une nouvelle confirmation.

Une réouverture ne supprime aucun paiement ni relevé. Après correction, une nouvelle version peut confirmer le complément restant. Un trop-perçu bloque tout nouveau paiement : **la saisie guidée d’un remboursement ou d’une annulation comptable reste à développer**. Aucun remboursement fictif n’est créé pour équilibrer les chiffres.

## Documents et notifications

Le document est un **Décompte des prestations et du paiement**, pas un bulletin de paie officiel. Il présente la période, les plages, les heures rémunérables, le tarif, les retenues, le net, le paiement de cette confirmation, le cumul payé et le solde. Les versions antérieures sont conservées.

La conversion en PDF se fait hors du verrou financier. Un nom déterministe permet de retrouver un fichier créé avant une interruption. Le document privé et les deux notifications sont ensuite publiés ensemble. Un échec du PDF ne défait pas le paiement ; sa relance ne réécrit pas les heures ou l’argent.

Chaque courrier référence le même PDF et un compte précis. Le compte, son adresse actuelle, son rôle et son association au moniteur sont revérifiés avant l’envoi. Un compte révoqué ou une association modifiée annule l’envoi correspondant. Le relevé est accessible à son moniteur et à la direction.

« Envoi confirmé par Google » ne signifie pas que le destinataire a lu le message. Une interruption d’envoi reste à vérifier ; la relance manuelle demande une explication pour éviter un renvoi aveugle.

## Installation et bascule

Procédure technique, à effectuer d’abord sur une copie de recette avec des personnes fictives :

1. Sauvegarder sources, propriétés, données et documents. Comparer la version effectivement publiée avec la version auditée. Ne pas remplacer une installation privée par l’installateur générique du dépôt public.
2. Mettre à jour les six fichiers de `deploy/`, dont le nouveau fichier HTML **SettlementUi**. Conserver les identifiants, les comptes et les propriétés de l’instance.
3. Exécuter `INSTALL_SETTLEMENTS_()` depuis l’éditeur autorisé : crée les trois tables manquantes et le déclencheur PDF toutes les cinq minutes. Cela n’active pas le nouveau parcours.
4. Rapprocher les paiements et clôtures historiques. Définir `SETTLEMENT_FROM_MONTH` au premier mois à traiter dans le nouveau circuit, au format `AAAA-MM`. Il n’existe pas de mois de bascule choisi automatiquement.
5. Vérifier le dossier Drive privé, les comptes activés du moniteur et de la direction, `DIRECTOR_NOTIFICATION_USER_ID`, l’adresse vérifiée de chacun, les notifications et le déclencheur `pDeliverMail_`.
6. Exécuter `ENABLE_SETTLEMENTS_()` : vérifie les prérequis, fixe `SETTLEMENT_START_MONTH` et active le circuit. La période déjà migrée ne peut plus être déplacée par cette fonction.
7. Publier une nouvelle version sur le déploiement existant, puis vérifier un parcours complet avec réception réelle des deux messages. Aucune opération financière d’essai sur les dossiers réels.

Apps Script peut masquer les fonctions privées suffixées `_` dans le menu d’exécution. Dans ce cas, utiliser temporairement des wrappers d’éditeur, sans les déployer :

```javascript
function runInstallSettlements(){ return INSTALL_SETTLEMENTS_(); }
function runEnableSettlements(){ return ENABLE_SETTLEMENTS_(); }
```

Supprimer les wrappers avant publication. Les fonctions d’installation vérifient l’identité de l’installateur ; elles ne sont pas des routes du portail.

**Pause :** mettre `SETTLEMENT_ENABLED=false` conserve les lectures des paiements déjà enregistrés et bloque les nouvelles confirmations. Ne pas revenir à une ancienne version qui ignore `PAYMENTS` et `SETTLEMENTS` après la première écriture. Conserver ce lecteur même pendant un correctif ou une suspension.

## Vérification restante

Recette réelle Google : installation incrémentale, comptes et permissions Drive, conversion PDF, quota courrier, réception dans les deux boîtes, deux sessions concurrentes, téléphone/iPad/ordinateur, clavier, affichage, récupération après coupure réseau. Les tests locaux ne prouvent pas ces résultats distants.

La démo facultative `/demo/?role=DIRECTOR&payments=1` montre le parcours avec des données fictives. Elle simule le paiement ; elle ne fabrique pas le PDF et n’envoie aucun courrier. Recharger efface ses changements.
