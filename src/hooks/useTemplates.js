import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { normalizeTemplate } from '../lib/workspace'

async function fetchTemplates(userId) {
  return supabase
    .from('templates')
    .select('*')
    .eq('user_id', userId)
    .order('updated_at', { ascending: false })
}

async function fetchCrossVariables(userId) {
  return supabase
    .from('cross_variables')
    .select('*')
    .eq('user_id', userId)
    .order('variable_name', { ascending: true })
}

export function useTemplates(userId, reportError) {
  const [templates, setTemplates] = useState([])
  const [crossVariables, setCrossVariables] = useState([])

  useEffect(() => {
    setTemplates([])
    setCrossVariables([])
    if (!userId) return undefined
    let active = true
    fetchTemplates(userId).then(({ data, error }) => {
      if (!active) return
      if (error) reportError(error)
      else setTemplates(data ?? [])
    })
    fetchCrossVariables(userId).then(({ data, error }) => {
      if (!active) return
      if (error) reportError(error)
      else setCrossVariables(data ?? [])
    })
    return () => {
      active = false
    }
  }, [userId, reportError])

  const saveTemplate = async (draft) => {
    const normalized = normalizeTemplate(draft)
    if (!userId || !normalized.name || !normalized.title || !normalized.content) return false
    const payload = { name: normalized.name, title: normalized.title, content: normalized.content }
    const query = normalized.id
      ? supabase.from('templates').update(payload).eq('id', normalized.id).eq('user_id', userId)
      : supabase.from('templates').insert({ ...payload, user_id: userId })
    const { data, error } = await query.select().single()
    if (error) {
      reportError(error)
      return false
    }
    // The most recently edited template comes first, as on initial load.
    setTemplates((current) => [data, ...current.filter((template) => template.id !== data.id)])
    return true
  }

  const deleteTemplate = async (id) => {
    const { error } = await supabase.from('templates').delete().eq('id', id).eq('user_id', userId)
    if (error) {
      reportError(error)
      return false
    }
    setTemplates((current) => current.filter((template) => template.id !== id))
    return true
  }

  const duplicateTemplate = async (template) => {
    const { data, error } = await supabase
      .from('templates')
      .insert({
        name: `${template.name} (copy)`,
        title: template.title,
        content: template.content,
        user_id: userId,
      })
      .select()
      .single()
    if (error) {
      reportError(error)
      return false
    }
    setTemplates((current) => [data, ...current])
    return true
  }

  const saveCrossVariables = async (rows) => {
    const removedIds = crossVariables
      .filter((variable) => variable.id && !rows.some((row) => row.id === variable.id))
      .map((variable) => variable.id)

    if (removedIds.length > 0) {
      const { error } = await supabase
        .from('cross_variables')
        .delete()
        .in('id', removedIds)
        .eq('user_id', userId)
      if (error) {
        reportError(error)
        return false
      }
    }

    for (const row of rows) {
      const fields = { variable_name: row.variable_name, default_value: row.default_value }
      const { error } = row.id
        ? await supabase.from('cross_variables').update(fields).eq('id', row.id).eq('user_id', userId)
        : await supabase.from('cross_variables').insert({ ...fields, user_id: userId })
      if (error) {
        reportError(error)
        return false
      }
    }

    const { data, error } = await fetchCrossVariables(userId)
    if (error) {
      reportError(error)
      return false
    }
    setCrossVariables(data ?? [])
    return true
  }

  return { templates, crossVariables, saveTemplate, deleteTemplate, duplicateTemplate, saveCrossVariables }
}
