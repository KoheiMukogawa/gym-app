import { supabase } from '../../lib/supabase'
import { conditionFromRow, conditionToColumns, type ConditionColumns, type WorkoutCondition } from './condition'

export async function fetchWorkoutCondition(workoutId: string): Promise<WorkoutCondition | null> {
  const { data, error } = await supabase.from('workouts')
    .select('condition, gear, gear_items, preworkout, preworkout_stim, preworkout_nonstim, started_at, note').eq('id', workoutId).maybeSingle()
  if (error) throw error
  return data ? conditionFromRow(data as ConditionColumns) : null
}

export async function saveWorkoutCondition(workoutId: string, value: WorkoutCondition): Promise<void> {
  const { error } = await supabase.from('workouts').update(conditionToColumns(value)).eq('id', workoutId).select('id').single()
  if (error) throw error
}
