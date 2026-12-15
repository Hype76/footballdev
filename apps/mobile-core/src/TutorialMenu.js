import { useState } from 'react'
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native'
import MaterialIcons from '@expo/vector-icons/MaterialIcons'
import { tutorialLink, tutorialsFor, tutorialRoles } from '../../../src/lib/tutorials'

export function TutorialMenu({ role, includeBeta = false, accent, text, border }) {
  const [expanded, setExpanded] = useState(false)
  const [failed, setFailed] = useState('')
  const items = tutorialsFor(role, includeBeta)
  if (!items.length) return null

  async function watch(id) {
    setFailed('')
    const url = tutorialLink(role, id, includeBeta)
    if (!url) return
    try { await Linking.openURL(url) } catch { setFailed(id) }
  }

  return <View>
    <Pressable
      accessibilityLabel="How To"
      accessibilityRole="button"
      accessibilityHint={tutorialRoles[role] + ' video guides'}
      accessibilityState={{ expanded }}
      aria-expanded={expanded}
      onPress={() => setExpanded(value => !value)}
      style={({ pressed }) => [styles.row, { borderBottomColor: border }, pressed && styles.pressed]}
    >
      <MaterialIcons accessible={false} name="play-circle-outline" size={26} color={accent} />
      <Text style={[styles.heading, { color: text }]}>How To</Text>
      <Text style={[styles.count, { color: text }]}>{items.length} {items.length === 1 ? 'video' : 'videos'}</Text>
      <MaterialIcons accessible={false} name={expanded ? 'expand-less' : 'expand-more'} size={24} color={accent} />
    </Pressable>
    {expanded && items.map(item => <View key={item.id}>
      <Pressable
        accessibilityRole="link"
        accessibilityHint="Opens the video in your browser"
        onPress={() => watch(item.id)}
        style={({ pressed }) => [styles.row, { borderBottomColor: border }, pressed && styles.pressed]}
      >
        <MaterialIcons accessible={false} name="play-arrow" size={22} color={accent} />
        <Text style={[styles.title, { color: text }]}>{item.title}{item.beta ? ' (beta)' : ''}</Text>
        <MaterialIcons accessible={false} name="open-in-new" size={18} color={accent} />
      </Pressable>
      {failed === item.id && <Text accessibilityRole="alert" style={[styles.notice, { color: text }]}>Couldn’t open the video. Check your browser and try again.</Text>}
    </View>)}
  </View>
}

const styles = StyleSheet.create({
  row: { minHeight: 52, paddingVertical: 10, paddingHorizontal: 4, gap: 10, flexDirection: 'row', alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth },
  heading: { flex: 1, fontSize: 17, fontWeight: '700' },
  count: { fontSize: 14 },
  title: { flex: 1, fontSize: 16, lineHeight: 22, fontWeight: '600' },
  notice: { paddingVertical: 8, fontSize: 15 },
  pressed: { opacity: 0.7 },
})
