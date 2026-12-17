export async function purgeSocialTests(db,now) {
  const {error,count}=await db.from('coach_social_test_windows').delete({count:'exact'}).lte('expires_at',now)
  if (error) throw new Error('Could not remove expired social test windows.')
  return count || 0
}
