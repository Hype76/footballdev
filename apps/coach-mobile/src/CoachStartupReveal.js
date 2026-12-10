import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { AccessibilityInfo, Animated, AppState, Easing, Image, StatusBar, StyleSheet, Text, useWindowDimensions, View } from 'react-native'

const artwork = require('../assets/coach-startup-reveal.jpg')
const columns = 4
const rows = 3
const lastFrame = columns * rows - 1
const inputRange = [0]
const horizontalFrames = [0]
const verticalFrames = [0]
for (let frame = 1; frame <= lastFrame; frame += 1) {
  const point = frame / lastFrame
  inputRange.push(point - 0.0001, point)
  horizontalFrames.push((frame - 1) % columns, frame % columns)
  verticalFrames.push(Math.floor((frame - 1) / columns), Math.floor(frame / columns))
}

export function CoachStartupReveal() {
  const { width, height } = useWindowDimensions()
  const frameWidth = Math.min(328, Math.max(1, width - 48), height * 0.65)
  const frameHeight = frameWidth * 36 / 41
  const [progress] = useState(() => new Animated.Value(1))
  const [artworkLoaded, setArtworkLoaded] = useState(false)
  const [reduceMotion, setReduceMotion] = useState(null)
  const [active, setActive] = useState(AppState.currentState === 'active' || !AppState.currentState)
  const started = useRef(false)
  const artworkStyle = useMemo(() => ({
    width: frameWidth * columns,
    height: frameHeight * rows,
    transform: [
      { translateX: progress.interpolate({ inputRange, outputRange: horizontalFrames.map(frame => -frame * frameWidth) }) },
      { translateY: progress.interpolate({ inputRange, outputRange: verticalFrames.map(frame => -frame * frameHeight) }) },
    ],
  }), [frameHeight, frameWidth, progress])

  useEffect(() => {
    let mounted = true
    let motionChanged = false
    const motion = AccessibilityInfo.addEventListener('reduceMotionChanged', value => {
      motionChanged = true
      setReduceMotion(value)
    })
    void AccessibilityInfo.isReduceMotionEnabled().then(value => {
      if (mounted && !motionChanged) setReduceMotion(value)
    }).catch(() => { if (mounted && !motionChanged) setReduceMotion(true) })
    const appState = AppState.addEventListener('change', state => setActive(state === 'active'))
    return () => { mounted = false; motion?.remove(); appState?.remove() }
  }, [])

  useLayoutEffect(() => {
    if (!artworkLoaded || !active || reduceMotion !== false || started.current) return undefined
    started.current = true
    progress.setValue(0)
    const animation = Animated.timing(progress, {
      duration: 1650,
      toValue: 1,
      easing: Easing.linear,
      isInteraction: false,
      useNativeDriver: true,
    })
    animation.start()
    return () => { animation.stop(); progress.setValue(1) }
  }, [active, artworkLoaded, progress, reduceMotion])

  return (
    <View style={styles.launch} testID="coach-startup-reveal">
      <StatusBar barStyle="light-content" />
      <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden
        style={[styles.frame, { width: frameWidth, height: frameHeight, opacity: reduceMotion === null ? 0 : 1 }]}>
        <Animated.View style={artworkStyle} testID="coach-startup-logo">
          <Image accessible={false} fadeDuration={0} onLoad={() => setArtworkLoaded(true)}
            resizeMode="stretch" resizeMethod="scale" source={artwork} style={styles.artwork} />
        </Animated.View>
      </View>
      <Text accessibilityLabel="Checking connection" accessibilityLiveRegion="polite" accessibilityRole="progressbar"
        accessibilityState={{ busy: true }} style={styles.status}>Checking connection…</Text>
    </View>
  )
}

const styles = StyleSheet.create({
  launch: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    backgroundColor: '#000000',
    justifyContent: 'center',
    padding: 24,
  },
  frame: { overflow: 'hidden' },
  artwork: { height: '100%', width: '100%' },
  status: { color: '#f2f2f2', fontSize: 15, textAlign: 'center' },
})
