# language: fr

Fonctionnalité: Gestion des contrats

@jira:PROJ-TODO
Scénario: Création d'un contrat

    Étant donné que je suis authentifié

    Quand je clique sur le menu "Données commerciales" 

    Et je clique sur le sous menu "Contrat" 

    Et je clique sur le lien "Nouveau contrat"

    Quand je renseigne les informations :
        | Champ             | Valeur                |
        | Libellé           | Contrat Auto          |
        | Date de début     | ${today}              |
        | Date de fin       | ${todayPlusOneYear}   |
        | Offre             | Offre (Mariem)        |
        | Description       | Description test      |
        | Titre du document | Document test         |
        | Marché n°         | MARCHE001             |
        | Intitulé          | Intitulé test         |
        | Titulaire         | Titulaire test        |
   
    Et je clique sur le bouton "Sauvegarder"

    Alors le message de succès est affiché "Le contrat {Libellé} a été créé avec succès !"
   
    Et je suis sur la page "Liste des contrats"

@jira:PROJ-TODO
Scénario: Consultation du détail d'un contrat

    Étant donné que je suis authentifié

    Quand je clique sur le menu "Données commerciales"

    Et je clique sur le sous menu "Contrat"

    Et je recherche "Contrat de référence test auto"

    Et je clique sur le lien "Voir le détail du contrat"

    Alors je suis sur la page "Détail du contrat Contrat de référence test auto"

    Et le fil d'ariane contient :
        | Données commerciales |
        | Contrat             |
        | Contrat #57         |

    Et les informations suivantes sont affichées :
        | Champ                       | Valeur                         |
        | Libellé                     | Contrat de référence test auto |
        | Description                 | Description test               |
        | Marché n° / Accord Cadre n° | MARCHE001                      |
        | Intitulé                    | Intitulé test                  |
        | Titulaire                   | Titulaire test                 |
        | Titre du document           | Document test                  |
        | Période d'activation        | Du 26/11/2026 au 26/11/2027    |

    Et les boutons suivants sont affichés :
        | Créer une campagne |
        | Modifier le contrat |

@jira:PROJ-TODO
Scénario: Consultation de la liste des contrats

    Étant donné que je suis authentifié

    Quand je clique sur le menu "Données commerciales"

    Et je clique sur le sous menu "Contrat"

    Alors je suis sur la page "Liste des contrats"

    Et le fil d'ariane contient :
        | Données commerciales |
        | Contrat             |

    Et les boutons suivants sont affichés :
        | Nouveau contrat |

    Et le champ de recherche est affiché

    Et les colonnes suivantes sont affichées :
        | # |
        | Offre |
        | Libellé |
        | Période d'activation |
        | Actions |

    Et la barre de pagination est affichée