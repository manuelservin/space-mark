'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { LayoutDashboard, Sparkles } from 'lucide-react'
import { clearAllResponses, deleteForm, saveForm } from '@/app/actions/forms'
import { AdminFormEditor } from '@/components/admin-form-editor'
import { AdminFormList } from '@/components/admin-form-list'
import { AdminResponsesActions } from '@/components/admin-responses-actions'
import { createEmptyForm } from '@/lib/forms/empty-form'
import type { FormField, FormRecord, FormResponseSummary } from '@/lib/forms/types'

type AdminWorkspaceProps = {
  initialData: {
    forms: FormRecord[]
    responses: FormResponseSummary[]
  }
  userName: string
}

const DEFAULT_PROPS: AdminWorkspaceProps = {
  initialData: {
    forms: [],
    responses: [],
  },
  userName: '',
}

const countResponses = (responses: FormResponseSummary[]): Record<string, number> => {
  return responses.reduce<Record<string, number>>((counts, response) => {
    const current = counts[response.formId]
    const next = current === undefined ? 1 : current + 1
    return { ...counts, [response.formId]: next }
  }, {})
}

const findForm = (forms: FormRecord[], id: string | null): FormRecord => {
  if (id === null) {
    return createEmptyForm()
  }
  const match = forms.find((form) => form.id === id)
  if (match === undefined) {
    throw new Error('El formulario seleccionado ya no existe.')
  }
  return match
}

const getRespondentName = (response: FormResponseSummary, fields: FormField[]) => {
  const normalizedFields = fields.map((field) => {
    const label = `${field.label} ${field.id}`.toLowerCase()
      .replaceAll('á', 'a').replaceAll('é', 'e').replaceAll('í', 'i').replaceAll('ó', 'o').replaceAll('ú', 'u')
      .replace(/[^a-z0-9 ]/g, ' ')
    return { field, label }
  })
  const getValue = (field: FormField | undefined) => field === undefined ? '' : response.answers[field.id]?.trim() ?? ''
  const fullNameField = normalizedFields.find(({ label }) => label.includes('nombre completo') || label.includes('nombre y apellido') || label.includes('nombre y apellidos') || label.includes('full name') || label.includes('complete name'))
  const fullName = getValue(fullNameField?.field)
  if (fullName) return fullName

  const firstNameField = normalizedFields.find(({ label }) => label.split(' ').some((word) => ['nombre', 'name', 'given'].includes(word)) || label.includes('first name'))
  const lastNameField = normalizedFields.find(({ label }) => label.split(' ').some((word) => ['apellido', 'apellidos', 'surname'].includes(word)) || label.includes('last name'))
  const firstName = getValue(firstNameField?.field)
  const lastName = getValue(lastNameField?.field)
  return [firstName, lastName].filter(Boolean).join(' ') || 'Nombre no indicado'
}

export const AdminWorkspace = (props: AdminWorkspaceProps) => {
  const attrs = {
    ...DEFAULT_PROPS,
    ...props,
  }
  const router = useRouter()
  const firstForm = attrs.initialData.forms[0]
  const [forms, setForms] = useState<FormRecord[]>(attrs.initialData.forms)
  const [selectedId, setSelectedId] = useState<string | null>(firstForm === undefined ? null : firstForm.id)
  const [draft, setDraft] = useState<FormRecord>(firstForm === undefined ? createEmptyForm() : firstForm)
  const [saved, setSaved] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  const [confirmingClear, setConfirmingClear] = useState(false)
  const [responses, setResponses] = useState<FormResponseSummary[]>(attrs.initialData.responses)

  useEffect(() => {
    const refreshInterval = window.setInterval(() => router.refresh(), 5000)
    return () => window.clearInterval(refreshInterval)
  }, [router])

  useEffect(() => {
    setForms(attrs.initialData.forms)
    setResponses(attrs.initialData.responses)
  }, [attrs.initialData.forms, attrs.initialData.responses])

  const applyDraft = (next: FormRecord) => {
    setDraft(next)
    setSaved(false)
    setError('')
  }

  const handleSelect = (id: string) => {
    const form = findForm(forms, id)
    setSelectedId(id)
    setConfirmingDelete(false)
    applyDraft(form)
  }

  const handleCreate = () => {
    setSelectedId(null)
    setConfirmingDelete(false)
    applyDraft(createEmptyForm())
  }

  const handleSave = async () => {
    setPending(true)
    setError('')
    try {
      const id = await saveForm({
        id: selectedId,
        title: draft.title,
        description: draft.description,
        fields: draft.fields,
        published: draft.published,
      })
      const stored: FormRecord = { ...draft, id }
      const nextForms = selectedId === null
        ? [stored, ...forms]
        : forms.map((form) => form.id === id ? stored : form)
      setForms(nextForms)
      setSelectedId(id)
      setDraft(stored)
      setSaved(true)
      router.refresh()
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'No se pudo guardar el formulario.'
      setError(message)
    }
    setPending(false)
  }

  const handleDelete = async () => {
    if (selectedId === null) {
      throw new Error('No hay un formulario guardado para eliminar.')
    }
    setPending(true)
    setError('')
    try {
      await deleteForm(selectedId)
      const nextForms = forms.filter((form) => form.id !== selectedId)
      setForms(nextForms)
      const next = nextForms[0]
      if (next === undefined) {
        setSelectedId(null)
        applyDraft(createEmptyForm())
      } else {
        setSelectedId(next.id)
        applyDraft(next)
      }
      setConfirmingDelete(false)
      router.refresh()
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'No se pudo eliminar el formulario.'
      setError(message)
    }
    setPending(false)
  }

  const handleExport = async () => {
    setPending(true)
    setError('')
    try {
      const result = await fetch('/api/admin/responses/export')
      if (!result.ok) {
        const text = await result.text()
        throw new Error(text)
      }
      const blob = await result.blob()
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = 'respuestas-spacemark.xlsx'
      link.click()
      URL.revokeObjectURL(url)
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'No se pudo exportar las respuestas.'
      setError(message)
    }
    setPending(false)
  }

  const handleClearResponses = async () => {
    setPending(true)
    setError('')
    try {
      await clearAllResponses()
      setResponses([])
      setConfirmingClear(false)
      router.refresh()
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'No se pudieron limpiar las respuestas.'
      setError(message)
    }
    setPending(false)
  }

  return (
    <main className="min-h-screen bg-background text-foreground">
      <aside className="fixed hidden h-screen w-64 overflow-y-auto border-r border-border bg-card p-6 lg:block">
        <a href="/" className="flex items-center gap-3 font-mono text-sm font-bold tracking-[.2em]">
          <span className="flex size-9 items-center justify-center rounded-xl bg-primary text-primary-foreground">
            <Sparkles size={17} />
          </span>
          SPACEMARK
        </a>
        <nav className="mt-16 space-y-2 text-sm">
          <div className="flex items-center gap-3 rounded-xl bg-muted px-3 py-3 font-medium">
            <LayoutDashboard size={17} /> Workspace
          </div>
        </nav>
        <div className="mt-10 space-y-8">
          <AdminFormList
            forms={forms}
            selectedId={selectedId}
            counts={countResponses(responses)}
            onSelect={handleSelect}
            onCreate={handleCreate}
          />
          <AdminResponsesActions
            count={responses.length}
            pending={pending}
            confirmingClear={confirmingClear}
            onExport={handleExport}
            onAskClear={() => setConfirmingClear(true)}
            onCancelClear={() => setConfirmingClear(false)}
            onConfirmClear={handleClearResponses}
          />
        </div>
      </aside>
      <section className="lg:ml-64">
        <header className="border-b border-border bg-card px-6 py-5 lg:px-10">
          <p className="font-mono text-xs uppercase tracking-[.2em] text-accent">Workspace / {attrs.userName}</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight">Formularios de análisis</h1>
        </header>
        <div className="space-y-8 p-6 lg:p-10">
          <div className="space-y-8 lg:hidden">
            <AdminFormList
              forms={forms}
              selectedId={selectedId}
              counts={countResponses(responses)}
              onSelect={handleSelect}
              onCreate={handleCreate}
            />
            <AdminResponsesActions
              count={responses.length}
              pending={pending}
              confirmingClear={confirmingClear}
              onExport={handleExport}
              onAskClear={() => setConfirmingClear(true)}
              onCancelClear={() => setConfirmingClear(false)}
              onConfirmClear={handleClearResponses}
            />
          </div>
          <AdminFormEditor
            form={draft}
            isNew={selectedId === null}
            saved={saved}
            pending={pending}
            error={error}
            confirmingDelete={confirmingDelete}
            onTitle={(title) => applyDraft({ ...draft, title })}
            onDescription={(description) => applyDraft({ ...draft, description })}
            onFields={(fields: FormField[]) => applyDraft({ ...draft, fields })}
            onPublished={(published) => applyDraft({ ...draft, published })}
            onSave={handleSave}
            onAskDelete={() => setConfirmingDelete(true)}
            onCancelDelete={() => setConfirmingDelete(false)}
            onConfirmDelete={handleDelete}
          />
          {draft.fields.filter((field) => field.type === 'number' && field.correctAnswer !== undefined && field.correctAnswer !== '').map((field) => {
            const target = Number(field.correctAnswer)
            const ranked = responses
              .filter((response) => response.formId === draft.id && Number.isFinite(Number(response.answers[field.id])) && response.answers[field.id] !== '')
              .map((response) => ({ response, value: Number(response.answers[field.id]), distance: Math.abs(Number(response.answers[field.id]) - target) }))
              .sort((first, second) => first.distance - second.distance)
            return (
              <section key={field.id} className="rounded-2xl border border-border bg-card p-6" aria-live="polite">
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <p className="font-mono text-xs uppercase tracking-[.16em] text-accent">Más cerca gana</p>
                    <h2 className="mt-1 text-xl font-medium">{field.label}</h2>
                  </div>
                  <p className="text-sm text-muted-foreground">Objetivo: <strong className="text-foreground">{target.toLocaleString('es-CL')}</strong> · {ranked.length} respuestas · actualización cada 5 s</p>
                </div>
                {ranked.length === 0 ? (
                  <p className="mt-5 text-sm text-muted-foreground">Aún no hay respuestas numéricas.</p>
                ) : (
                  <ol className="mt-5 divide-y divide-border">
                    {ranked.slice(0, 10).map(({ response, value, distance }, index) => (
                      <li key={response.id} className="flex items-center justify-between gap-4 py-3 text-sm">
                        <span><strong className="mr-3 text-accent">{index + 1}.</strong>{getRespondentName(response, draft.fields)}</span>
                        <span className="text-right tabular-nums">{value.toLocaleString('es-CL')} <span className="text-muted-foreground">· diferencia {distance.toLocaleString('es-CL')}</span></span>
                      </li>
                    ))}
                  </ol>
                )}
              </section>
            )
          })}
        </div>
      </section>
    </main>
  )
}
