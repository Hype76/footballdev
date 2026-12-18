import { Alert, Linking, Text, View } from 'react-native'
import { splitPostedLinks } from './postedLinks.js'

export function PostedText({ children, style, selectable = true }) {
  return <Text selectable={selectable} style={style}>{splitPostedLinks(children).map((part, index) =>
    part.url ? <Text key={index} accessibilityRole="link" style={{ textDecorationLine: 'underline', fontWeight: '700' }}
      onPress={() => void Linking.openURL(part.url).catch(() => Alert.alert('Could not open this link', 'Please check the link and try again.'))}
    >{part.text}</Text> : part.text)}</Text>
}

export function PinnedEventNotes({ notes, pinned, styles, colors = {} }) {
  if (!pinned || !String(notes || '').trim()) return null
  return <View accessibilityLabel="Pinned event notes" style={{ borderLeftWidth: 4, borderLeftColor: colors.accentText || colors.accent || '#197781', padding: 12, gap: 6 }}>
    <Text style={styles.cardTitle}>Pinned notes</Text>
    <PostedText style={styles.body}>{notes}</PostedText>
  </View>
}
