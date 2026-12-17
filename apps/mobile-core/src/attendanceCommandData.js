import { supabase } from './supabase'
import { withMobileAsyncTimeout } from './http'

export async function prepareAttendanceChoices(choices) {
  const positions = choices.map((choice, index) => choice ? index : -1).filter(index => index >= 0)
  const prepared = Array(choices.length).fill(null)
  // Read-only preparation occurs during resource loading, never during a choice press.
  for (let offset = 0; offset < positions.length; offset += 200) {
    const indexes = positions.slice(offset, offset + 200)
    const { data, error } = await supabase.rpc('prepare_mobile_attendance_choices', { choices_value: indexes.map(index => choices[index]) })
    if (error) return prepared // Existing synchronous behaviour remains available until server contract is installed.
    indexes.forEach((index, position) => { prepared[index] = data?.[position] || null })
  }
  return prepared
}

export async function executeAttendanceCommand(command, { foreground = false } = {}) {
  const { route, target, baseline } = command.preparation
  const request = supabase.rpc('apply_mobile_attendance_command', {
    command_id_value: command.id, route_value: route, target_value: target,
    expected_value: baseline, response_value: command.response,
  })
  const { data, error } = foreground || route.startsWith('coach_')
    ? await withMobileAsyncTimeout(signal => request.abortSignal(signal), { abort: true, timeoutMs: foreground ? 4000 : 10000 })
    : await request
  if (error) throw error
  return data
}
