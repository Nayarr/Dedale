export type BuildingId = 'INFO' | 'RT' | 'CHIMIE' | 'GEA'
export type RoomState = 'free' | 'shared' | 'dnd' | 'occupied' | 'class'
export type PresenceMode = 'open' | 'dnd'

export interface Room {
  id: string
  building_id: BuildingId
  floor: number | null
  label: string | null
  bookable: boolean
  /** Partie d'une salle à cloison mobile (006, 006 bis) : on réserve la salle indiquée ici. */
  part_of: string | null
}

export interface RoomStatus {
  room_id: string
  building_id: BuildingId
  floor: number | null
  status: RoomState
  class_module: string | null
  class_ends_at: string | null
  people: number
  dnd_until: string | null
  free_until: string | null
}

export interface FreeRoom {
  room_id: string
  building_id: BuildingId
  floor: number | null
  people: number
  free_until: string | null
}

export interface ClassRow {
  id: number
  room_id: string | null
  starts_at: string
  ends_at: string
  module: string
  kind: string | null
  cancelled: boolean
  promo_name?: string | null
}

export interface Presence {
  id: string
  user_id: string
  room_id: string
  mode: PresenceMode
  group_size: number
  note: string | null
  starts_at: string
  ends_at: string
  checked_in_at: string | null
  ended_at: string | null
  end_reason: 'left' | 'cancelled' | 'contested' | 'no_checkin' | null
}

export interface LivePresence extends Presence {
  display_name: string
  effective_end: string
}

export interface Report {
  id: number
  room_id: string
  kind: 'occupied' | 'empty'
  note: string | null
  created_at: string
  expires_at: string
}

export interface Announcement {
  id: number
  message: string
  level: 'info' | 'warning'
  starts_at: string
  ends_at: string | null
}

export interface Profile {
  id: string
  display_name: string
  dnd_banned_until: string | null
  /** date de création du compte côté appli (toujours remplie depuis le nom bloqué) */
  onboarded_at: string | null
  /** formation choisie pour l'emploi du temps (null : pas encore choisie) */
  promo_id: number | null
  group_td: string | null
  group_tp: string | null
}

export interface Promo {
  id: number
  department_id: number
  name: string
}

/** Séance d'une promo, pour l'emploi du temps. */
export interface PromoClass {
  id: number
  room_id: string | null
  room_raw: string
  starts_at: string
  ends_at: string
  module: string
  kind: string | null
  teacher: string | null
  cancelled: boolean
}

export type TeacherState = 'class' | 'free' | 'off'

export interface TeacherStatus {
  name: string
  status: TeacherState
  room_id: string | null
  room_label: string | null
  building_id: BuildingId | null
  floor: number | null
  module: string | null
  ends_at: string | null
  last_room_label: string | null
  last_ends_at: string | null
  next_room_id: string | null
  next_room_label: string | null
  next_building_id: BuildingId | null
  next_module: string | null
  next_starts_at: string | null
  free_from: string
  free_until: string | null
  departments: string[] | null
  week_classes: number
}

export interface TeacherClass {
  starts_at: string
  ends_at: string
  room_id: string | null
  room_label: string | null
  building_id: BuildingId | null
  floor: number | null
  module: string
  kind: string | null
  promos: string[]
}
