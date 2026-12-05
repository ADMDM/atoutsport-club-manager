# Une page pour confirmer les heures et un paiement effectué

## État de cette proposition

Spécification du 5 décembre 2026. **Le parcours unifié décrit ici n’est pas encore implémenté ou déployé.** Les correctifs de cette branche portent sur la lecture groupée des tables, le refus d’une approbation sans paramètres financiers complets et la préservation des fichiers après une réponse réseau perdue. Ils ne créent aucun paiement et n’envoient aucun nouveau courrier.

La construction et les 244 tests locaux passent, dont six nouveaux tests de régression. Ces simulations ne remplacent pas une recette Google ni une mesure de vitesse dans le navigateur.

## Comportement attendu

La direction confirme les heures retenues et **un paiement déjà effectué** hors de l’application. Le bouton n’ordonne aucun virement. Le montant provient du calcul serveur et reste visible avant confirmation ; il n’est pas ressaisi dans le dossier de la personne.

La page mensuelle affiche les personnes ayant une activité pertinente : heures déclarées, heures attendues d’une personne active, ou remplacement du mois. Une personne inactive ayant effectué un remplacement reste visible. Une simple activation de compte ne signifie pas une présence au travail.

Chaque ligne présente les heures proposées et retenues, le tarif applicable, les retenues, le montant net, les paiements déjà enregistrés, le solde à enregistrer, l’état de validation et l’état du document. La direction peut ouvrir le détail sans changer de page, corriger les heures avec un motif, ou demander une correction au moniteur.

Le bouton principal est **« Confirmer les heures et le paiement effectué »**. La date réelle, le mode et une référence sont proposés à côté du montant calculé. Une case explicite atteste que ce paiement a été effectué. Exemple fictif : décompte net de 240 €, acompte déjà enregistré de 100 €, paiement de 140 € à enregistrer. L’action ajoute 140 €, jamais 240 € une seconde fois.

Les personnes sans tarif ou avec un rapprochement non résolu restent visibles avec une explication et une action pour résoudre le problème. Un montant nul volontaire et confirmé reste distinct d’un tarif absent. Un solde négatif exige une régularisation dédiée. Les paiements partiels restent possibles sur la même page dans un mode explicite ; ils ne sont pas marqués « soldés ».

## Une source de vérité pour le décompte

Aujourd’hui, `pReview_` approuve une déclaration et conserve son calcul, tandis que `payrollReport_` calcule le décompte historique depuis le planning et les ajustements. Les déclarations sont prises en compte par ce dernier pour la visibilité, pas comme base unique des heures payables. `monthlyFollowup_` conserve encore un statut manuel indépendant.

Le futur décompte doit partir des heures retenues et des paramètres figés pour la période. Le planning demeure la référence de comparaison. Les corrections historiques doivent être rapprochées pour éviter de les compter à la fois dans la déclaration et dans un ajustement. Les tarifs du contrat et les tarifs de rémunération mensuelle ont des usages différents : aucune copie rétroactive automatique.

Le dossier, le suivi mensuel, la vue du moniteur et le document doivent lire le même décompte. Les anciens boutons de saisie de paiement doivent rediriger vers ce parcours lorsqu’il est activé, et non conserver une seconde voie d’écriture.

## Commande serveur et reprise

1. Une prévisualisation serveur produit un devis de calcul avec identifiant de fiche, révision, montant en centimes et empreinte des sources financières.
2. La confirmation transmet un identifiant de requête stable, cette révision et cette empreinte, ainsi que l’attestation de paiement, la date, le mode et la référence. Les nombres du navigateur ne font pas autorité.
3. Sous un verrou court, le serveur relit le compte et ses droits, les révisions, les tarifs et les paiements existants. Un changement impose une nouvelle prévisualisation. Il vérifie aussi remplacements, récupérations, périodes et corrections.
4. Une seule transaction dans le registre canonique enregistre l’approbation, le paiement, l’événement d’historique, le résultat de la commande et la tâche de génération documentaire.
5. Après perte de réponse, une nouvelle demande avec le même identifiant retrouve ce résultat. Réutiliser cet identifiant avec un contenu différent est refusé. Deux identifiants distincts visant une même révision ne doivent pas créer deux paiements.
6. La génération du PDF, sa publication et les deux courriers sont exécutés après la transaction. Leur reprise ne relance jamais l’écriture financière.

Deux classeurs Sheets et Drive ne partagent pas une transaction atomique. Il faut donc un registre canonique unique et des projections reprenables vers l’administration historique, avec identifiants stables et état de synchronisation visible. Ajouter des appels successifs à l’approbation puis à `saveManagementRow` ne suffit pas.

La rectification d’un mois payé conserve l’ancienne décision et son PDF. Elle crée une version et, si nécessaire, une régularisation ; elle n’efface pas le paiement effectué.

## Document et courrier

Le document présente la période, les heures retenues, les tarifs et retenues, le net dû, les paiements enregistrés, le solde, la date de validation et un numéro de version. Intitulé proposé : **Décompte mensuel des prestations et du paiement**. Il ne faut pas présenter automatiquement ce relevé comme un bulletin de paie officiel.

Le même PDF est archivé une fois dans les documents privés du moniteur. Deux notifications autorisées séparément, à la direction et au moniteur, référencent cette même version. Le rôle et l’adresse du destinataire sont vérifiés au moment de l’envoi ; aucune liste globale de destinataires n’est acceptée depuis le navigateur.

Afficher séparément « paiement enregistré », « PDF en préparation / disponible / en erreur » et « courrier en attente / envoi confirmé / résultat incertain ». Une acceptation par le transport de courrier ne prouve pas une lecture ni une livraison dans la boîte de réception. Un envoi incertain appelle une vérification, pas un renvoi aveugle.

## Performance

Le verrou global couvre actuellement toutes les requêtes RPC et le lot d’envoi de courriers. Il doit être réduit après une séparation explicite des lectures réellement pures et des mutations. Les contrôles de révocation et les révisions doivent rester effectifs.

Les correctifs actuels regroupent les lectures `TIMESHEETS` et `RECOVERIES` nécessaires à une vue mensuelle, avec un cache limité à l’exécution. Le test du mécanisme sur trois tables passe de quatre appels distants (métadonnées comprises) à deux. Cela ne signifie pas que le site est deux fois plus rapide.

Étapes suivantes : limiter les relectures des tables dans le dossier historique, construire les index mensuels une fois, conserver la coque de l’interface administrative entre les navigations, puis mesurer les requêtes et les octets. Déplacer seulement le HTML sur un autre hébergeur ne supprimera pas les appels Apps Script.

## Recette et bascule

Tester dans un projet Google isolé : confirmation nominale, paiement déjà enregistré, acompte, solde nul, trop-perçu, double clic, réponse perdue après commit, double session, révision modifiée, tarif absent, taux nul confirmé, absence/remplacement, récupération déjà payée, correction après paiement, panne PDF, panne courrier, changement d’adresse et refus pour un autre moniteur ou un rôle non autorisé.

Comparer les résultats des deux moteurs sur les données de recette avant de migrer. Rapprocher séparément les paiements existants sans modifier leur date réelle ni leur mois d’imputation. Conserver les identifiants, les documents et les historiques. Activer ensuite le nouveau parcours par paramètre, après contrôle des résultats et sauvegarde. Un retour à l’ancien écran doit maintenir le nouveau registre financier lisible : revenir en arrière ne doit pas oublier un paiement.

Mesurer avant/après sur les mêmes comptes et mois : connexion, suivi, détail, validation, documents et retour au suivi ; vingt lectures par parcours, médiane et 95e percentile, session froide et chaude. Utiliser uniquement des données fictives pour les essais de mutation ou de concurrence. Refaire la recette sur téléphone, iPad et ordinateur, y compris les erreurs réseau et la navigation au clavier.
