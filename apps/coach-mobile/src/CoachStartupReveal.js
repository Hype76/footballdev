import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { AccessibilityInfo, Animated, AppState, Easing, Image, StatusBar, StyleSheet, Text, useWindowDimensions, View } from 'react-native'

const artwork = require('../assets/coach-startup-reveal.jpg')
const frameCount = 3
const REVEAL_DURATION_MS = 1100
const REVEAL_FALLBACK_MS = 1800

function ArtworkLayer({ frame, width, height, motion, testID, onLoad, onError }) {
  return (
    <Animated.View style={[styles.layer, motion]} testID={testID}>
      <Image accessible={false} fadeDuration={0} onLoad={onLoad} onError={onError}
        resizeMode="stretch" resizeMethod="scale" source={artwork}
        style={{ width: width * frameCount, height, transform: [{ translateX: -frame * width }] }} />
    </Animated.View>
  )
}

export function CoachStartupReveal({ onComplete }) {
  const { width, height } = useWindowDimensions()
  const frameWidth = Math.min(328, Math.max(1, width - 48), height * 0.65)
  const frameHeight = frameWidth * 36 / 41
  const [progress] = useState(() => new Animated.Value(0))
  const [artworkStatus, setArtworkStatus] = useState('loading')
  const [reduceMotion, setReduceMotion] = useState(null)
  const [active, setActive] = useState(AppState.currentState === 'active' || !AppState.currentState)
  const started = useRef(false)
  const completed = useRef(false)
  const finish = useCallback(() => {
    if (completed.current) return
    completed.current = true
    progress.setValue(1)
    onComplete?.()
  }, [onComplete, progress])
  const motion = useMemo(() => {
    const animate = (inputRange, outputRange) => progress.interpolate({ inputRange, outputRange, extrapolate: 'clamp' })
    return {
      arcs: {
        opacity: animate([0, 0.12, 0.43], [0.4, 1, 0]),
        transform: [
          { rotate: animate([0, 0.43], ['-12deg', '15deg']) },
          { scale: animate([0, 0.43], [1.02, 0.78]) },
        ],
      },
      crest: {
        opacity: animate([0.09, 0.34, 0.68, 0.91], [0, 1, 1, 0]),
        transform: [
          { translateY: animate([0.36, 0.76], [0, -frameHeight * 0.155]) },
          { scale: animate([0.09, 0.36, 0.76], [0.88, 1, 0.67]) },
        ],
      },
      logo: {
        opacity: animate([0.67, 0.94], [0, 1]),
        transform: [{ translateY: animate([0.67, 0.94], [frameHeight * 0.024, 0]) }],
      },
    }
  }, [frameHeight, progress])

  useEffect(() => {
    let mounted = true
    let motionChanged = false
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', value => {
      motionChanged = true
      setReduceMotion(value)
    })
    void AccessibilityInfo.isReduceMotionEnabled().then(value => {
      if (mounted && !motionChanged) setReduceMotion(value)
    }).catch(() => { if (mounted && !motionChanged) setReduceMotion(true) })
    const appState = AppState.addEventListener('change', state => setActive(state === 'active'))
    return () => { mounted = false; subscription?.remove(); appState?.remove() }
  }, [])

  useEffect(() => {
    if (!active || completed.current) return undefined
    const timeout = setTimeout(() => {
      if (completed.current) return
      setReduceMotion(value => value ?? true)
      finish()
    }, REVEAL_FALLBACK_MS)
    return () => clearTimeout(timeout)
  }, [active, finish])

  useLayoutEffect(() => {
    if (!active || completed.current) return undefined
    if (reduceMotion === true || artworkStatus === 'failed' || started.current) {
      finish()
      return undefined
    }
    if (artworkStatus !== 'loaded' || reduceMotion !== false) return undefined
    started.current = true
    const animation = Animated.timing(progress, {
      duration: REVEAL_DURATION_MS,
      toValue: 1,
      easing: Easing.inOut(Easing.cubic),
      isInteraction: false,
      useNativeDriver: true,
    })
    animation.start(({ finished }) => { if (finished) finish() })
    return () => animation.stop()
  }, [active, artworkStatus, finish, progress, reduceMotion])

  const showMotion = reduceMotion === false
  return (
    <View style={styles.launch} testID="coach-startup-reveal">
      <StatusBar barStyle="light-content" />
      <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden
        style={[styles.frame, { width: frameWidth, height: frameHeight, opacity: reduceMotion === null ? 0 : 1 }]}>
        {showMotion ? <>
          <ArtworkLayer frame={0} width={frameWidth} height={frameHeight} motion={motion.arcs} testID="coach-startup-arcs" />
          <ArtworkLayer frame={1} width={frameWidth} height={frameHeight} motion={motion.crest} testID="coach-startup-crest" />
        </> : null}
        <ArtworkLayer frame={2} width={frameWidth} height={frameHeight} motion={showMotion ? motion.logo : undefined}
          onLoad={() => setArtworkStatus('loaded')} onError={() => setArtworkStatus('failed')} testID="coach-startup-logo" />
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
  layer: { ...StyleSheet.absoluteFillObject, overflow: 'hidden' },
  status: { color: '#f2f2f2', fontSize: 15, textAlign: 'center' },
})
