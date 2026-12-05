# Audit et corrections — 5 décembre 2026

**État : code corrigé et testé localement ; publication du portail non effectuée.** Dernière source publiée identifiée dans les archives : version du 25 novembre. L’onglet connecté est inaccessible dans cette session, donc la version actuellement servie et les données de production n’ont pas été revérifiées.

## Incohérences traitées

| Constat | Correction préparée | Preuve / limite |
| --- | --- | --- |
| Validation des heures et encodage du paiement dans deux écrans | Page unique, montant proposé, confirmation d’un règlement déjà effectué | Tests du parcours et du double clic ; recette Google restante |
| Déclaration validée et décompte historique calculés séparément | Projection des heures et tarifs validés dans les dossiers et décomptes des mois migrés | Tests des montants ; rapprochement des anciens mois avant activation |
| Statut mensuel manuel pouvant contredire la fiche | Statut issu du portail et lien vers la page unique | Projection par mois, contrats conservés |
| Une seconde saisie pouvait compter un paiement déjà encodé | Solde tenant compte des anciens paiements, requête identifiée, contrôle de révision et empreinte | Paiement complet, acompte, solde nul, réponse perdue et double clic simulés |
| PDF ou courriel pouvant échouer après paiement | Tâches séparées, reprise du document ou du courrier uniquement | Panne avant/après publication et réutilisation du fichier testées |
| Relevé à envoyer aux deux destinataires | Même document privé, deux notifications avec vérification actuelle des droits | Révocation, changement de rôle et association testés ; réception réelle non testée |
| Validation financière possible sans tarif complet | Refus si tarif, retenues ou charges non confirmés ; zéro explicite accepté | Régression automatisée |
| Fichier susceptible d’être supprimé après réponse réseau perdue | Relecture fraîche ; fichier conservé si résultat incertain | Régression automatisée |
| Correction directe de direction insuffisamment expliquée | Deux choix visibles : correction personnelle ou retour au moniteur ; auteur et motif conservés | Fonction existante préservée et intégrée sur la nouvelle page |
| Ancien écran proposant de ressaisir le paiement | Dossier et détail du mois migré dirigés vers Heures et paiements ; garde côté serveur | Anciennes périodes conservées |
| Paiements modifiables par des rôles administratifs trop larges | Confirmation et écritures historiques de paiement réservées à la direction | Contrôle serveur ; lecteur documentaire financier limité au titulaire et à la direction |
| Lectures et envois bloquant les autres opérations | Lectures mensuelles pures sans verrou global, droits revérifiés ; verrou libéré entre courriels | Tests de révocation pendant lecture et d’arrêt de file |
| Lectures répétées dans un dossier | Cache de tables limité à une lecture administrative, désactivé pour les mutations ; lectures portail groupées | Tests de compte d’appels et de fraîcheur |
| Interface administrative téléchargée à chaque retour | Cache court du HTML dans la session, lié au compte et au rôle | Aucun cache partagé de dossiers ; iframe encore recréée |

## Éléments déjà corrects, conservés

- Le suivi masque les personnes sans activité pertinente et conserve les remplacements, même pour une personne devenue inactive.
- Les récupérations déjà rémunérées ne sont pas payées une seconde fois ; leurs crédits et conflits restent contrôlés.
- L’historique distingue l’envoi du moniteur et la correction de la direction.
- Les fichiers de `apps-script/`, `deploy/` et `demo/` ont des rôles différents : sources, livraison et simulation. Ils ne constituent pas des doublons à supprimer.
- La partie TV et les données administratives privées restent séparées.

## Points encore ouverts

1. **Publication et recette connectée** : non réalisées. Le blocage observé concerne l’outil de navigation de cette session ; il ne prouve pas une panne du site.
2. **Temps réel de chargement** : aucun chiffre avant/après en production. Mesurer connexion, suivi, dossier, confirmation et documents sur mêmes comptes et mois, sessions froide/chaude, médiane et 95e percentile.
3. **Historique financier** : rapprocher anciens ajustements, clôtures et paiements avant le mois de bascule. Aucun ancien montant n’a été migré ou corrigé dans les données réelles.
4. **Trop-perçu / mauvais paiement** : les nouvelles confirmations bloquent le dépassement. Un écran de remboursement et d’annulation traçable reste à développer ; aucune suppression silencieuse de paiement.
5. **Connexion et présence** : un compte activé n’est pas une preuve de dernière connexion ni de présence au travail. Aucun chiffre réel nouveau ne peut être annoncé sans consulter les journaux appropriés.
6. **Ergonomie sur appareils** : tests DOM simulés réussis, mais nouveau parcours encore à vérifier visuellement sur téléphone, iPad et ordinateur. La démo publique reste partielle.
7. **GitHub Actions** : le run antérieur n° 47500825804 n’a pas démarré, compte verrouillé pour un problème de facturation selon le message GitHub. Les résultats locaux ne sont pas des résultats CI distants.

## Hébergement et Raspberry Pi

Le serveur actuel utilise les services Apps Script, Sheets, Drive et MailApp. Déplacer simplement le HTML sur un Pi ne supprime pas ces appels. Un hébergement entièrement local demanderait un autre serveur applicatif, une base de données, l’authentification, les PDF, un service d’envoi de courriels, HTTPS, des sauvegardes et une reprise après panne.

Pour le Pi 4 de 1 Go envisagé, la recommandation d’architecture est de garder le Pi comme lecteur TV, et le portail administratif indépendant. C’est un choix de disponibilité et de maintenance pour ce projet, pas un résultat de benchmark matériel. L’emplacement près du bassin et le risque d’humidité renforcent l’intérêt de cette séparation. Aucun transfert vers un Pi n’a été effectué.

Une migration future vers un serveur dédié peut se décider après mesures du portail optimisé. Elle ne doit pas servir de raccourci pour laisser les incohérences financières dans le code.

Références techniques consultées : [bonnes pratiques Apps Script](https://developers.google.com/apps-script/guides/support/best-practices) et [applications web Apps Script](https://developers.google.com/apps-script/guides/web). Google recommande notamment de réduire les appels distants et de regrouper les lectures/écritures ; ces recommandations ne fournissent pas un gain mesuré pour ce site.

La procédure et les règles de la candidate sont décrites dans [Heures et paiement effectué](EVOLUTION_VALIDATION_PAIEMENT.md). L’état des tests est dans [Validation](VALIDATION.md).
