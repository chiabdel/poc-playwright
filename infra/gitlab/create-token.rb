# Crée (si besoin) le jeton d'accès personnel de root utilisé par le provisionnement.
# Lancé par infra/poc-up.sh :  gitlab-rails runner /opt/poc/create-token.rb
# La valeur du jeton vient de la variable d'environnement POC_ADMIN_TOKEN.

value = ENV.fetch('POC_ADMIN_TOKEN')
existing = PersonalAccessToken.find_by_token(value)

if existing&.active?
  puts 'Jeton de provisionnement déjà présent.'
else
  user = User.find_by_username!('root')
  attrs = {
    name: 'poc-provisioning',
    scopes: %w[api create_runner],
    expires_at: 364.days.from_now,
  }
  if PersonalAccessToken.column_names.include?('organization_id') && defined?(Organizations::Organization)
    attrs[:organization_id] = Organizations::Organization.default_organization.id
  end
  token = user.personal_access_tokens.build(attrs)
  token.set_token(value)
  token.save!
  puts 'Jeton de provisionnement créé.'
end
