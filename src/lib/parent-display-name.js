export function parentDisplayName(value) {
  const name = typeof value === 'string' ? value.trim() : ''
  if (name.length < 2 || name.length > 80 || /[@<>\p{Cc}]/u.test(name)) {
    throw new Error('Use 2 to 80 characters for your display name. Leave out email addresses and the symbols < and >.')
  }
  return name
}
