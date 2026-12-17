// Discard any unaccepted private preview when a coach next saves an edit.
export function clearProposal(story) {
  if (!story) return story
  const clean = {...story}
  delete clean.proposal
  delete clean.writingAt
  return clean
}

export function reviewView(row, render) {
  const current = render(row)
  return {
    ...current,
    ...(row.story?.missed && { omitted: true }),
    ...(current.policy.mode !== 'hidden' && {
      remaining: 0,
      edited: Boolean(row.edit && row.edit === current.text),
    }),
  }
}
