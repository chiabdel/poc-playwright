# Configuration Omnibus du GitLab local du POC (non destinée à la production).

# URL vue depuis le poste (navigateur). Le port d'écoute de nginx en découle (8929).
# Depuis le réseau Docker du POC, GitLab est joignable sur http://gitlab:8929.
external_url 'http://localhost:8929'

# Allègement mémoire : un seul processus Puma, Sidekiq réduit, pas de monitoring.
puma['worker_processes'] = 0
sidekiq['concurrency'] = 10
prometheus_monitoring['enable'] = false
gitlab_kas['enable'] = false
gitlab_rails['usage_ping_enabled'] = false
