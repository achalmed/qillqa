/**
 * UBIGEOS (2026-10-27): el catálogo INEI de departamentos, provincias y distritos que sirve la API
 * (`GET /api/directorio/ubigeos`, ~110 KB, con `Cache-Control` de un día). Se pide una vez por sesión y se comparte
 * entre los formularios (el de contacto y el de institución). `defecto` es el distrito que proponen los selectores
 * en una ficha nueva (`UBIGEO_DEFECTO` del servidor; de fábrica, Ayacucho / Huamanga / Ayacucho).
 */
import { useEffect, useState } from 'react'
import { api } from './api'

export interface Nodo { codigo: string; nombre: string }
export interface Provincia extends Nodo { distritos: Nodo[] }
export interface Departamento extends Nodo { provincias: Provincia[] }
/** `despacho`: el departamento de la entidad (DEPARTAMENTO_DESPACHO del servidor), el lugar con que abre Contactos (2026-11-14). */
export interface Ubigeos { defecto: string; despacho?: string; departamentos: Departamento[] }

let promesa: Promise<Ubigeos> | null = null

export function cargarUbigeos(): Promise<Ubigeos> {
  if (!promesa) {
    // `?v=2` (2026-11-14): la respuesta trae `despacho`; la versión deja atrás la copia de un día que guarda el navegador.
    promesa = api<Ubigeos>('/api/directorio/ubigeos?v=2').catch((e) => { promesa = null; throw e })
  }
  return promesa
}

/** El catálogo, o null mientras llega (los selectores se muestran deshabilitados). */
export function useUbigeos(): Ubigeos | null {
  const [u, setU] = useState<Ubigeos | null>(null)
  useEffect(() => { cargarUbigeos().then(setU).catch(() => {}) }, [])
  return u
}

const mismo = (a: string, b: string) => a.localeCompare(b, 'es', { sensitivity: 'base' }) === 0

export const departamentoDe = (u: Ubigeos, nombre: string) => u.departamentos.find((d) => mismo(d.nombre, nombre)) ?? null
export const provinciaDe = (u: Ubigeos, departamento: string, nombre: string) =>
  departamentoDe(u, departamento)?.provincias.find((p) => mismo(p.nombre, nombre)) ?? null

/** Departamento, provincia y distrito de un código (del nivel que tenga: `050000`, `050100` o `050101`). */
export function nombresDe(u: Ubigeos, codigo: string): { departamento: string; provincia: string; distrito: string } {
  const dep = u.departamentos.find((d) => d.codigo === codigo.slice(0, 2))
  const prov = codigo.slice(2, 4) !== '00' ? dep?.provincias.find((p) => p.codigo === codigo.slice(0, 4)) : undefined
  const dist = codigo.slice(4, 6) !== '00' ? prov?.distritos.find((d) => d.codigo === codigo) : undefined
  return { departamento: dep?.nombre ?? '', provincia: prov?.nombre ?? '', distrito: dist?.nombre ?? '' }
}

/** El lugar por defecto de una ficha nueva. */
export const porDefecto = (u: Ubigeos) => nombresDe(u, u.defecto)

/** Una ficha nueva sin lugar, con el lugar por defecto (departamento, provincia y distrito); la que ya trae alguno, igual. */
export async function conLugarPorDefecto<T extends { departamento?: string; lugar?: string }>(ficha: T): Promise<T> {
  if ((ficha.departamento ?? '').trim() || (ficha.lugar ?? '').trim()) return ficha
  try {
    return { ...ficha, ...porDefecto(await cargarUbigeos()) }
  } catch {
    return ficha
  }
}

const plano = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()

/** El lugar que nombra una institución («Municipalidad Distrital de Ayna», «Municipalidad Provincial de Huamanga»,
 *  «Gobierno Regional de Ayacucho», «UGEL Huanta»), o null. Ante un nombre repetido gana el departamento por defecto. */
export function lugarDesdeNombre(u: Ubigeos, nombre: string): { departamento: string; provincia: string; distrito: string } | null {
  const n = plano(nombre)
  const m = /\b(distrital|provincial|regional) de (.+)$/.exec(n) ?? /^ugel (.+)$/.exec(n)
  if (!m) return null
  const nivel = m.length === 3 ? m[1] : 'provincial'
  const buscado = (m[2] ?? m[1]).replace(/[,(].*$/, '').trim()
  const defecto = u.defecto.slice(0, 2)
  const primero = <T extends Nodo>(xs: T[]) => xs.find((x) => x.codigo.startsWith(defecto)) ?? xs[0]
  if (nivel === 'regional') {
    const dep = u.departamentos.find((d) => plano(d.nombre) === buscado)
    return dep ? nombresDe(u, `${dep.codigo}0000`) : null
  }
  if (nivel === 'provincial') {
    const provs = u.departamentos.flatMap((d) => d.provincias).filter((p) => plano(p.nombre) === buscado)
    return provs.length ? nombresDe(u, `${primero(provs).codigo}01`) : null
  }
  const dists = u.departamentos.flatMap((d) => d.provincias).flatMap((p) => p.distritos).filter((x) => plano(x.nombre) === buscado)
  return dists.length ? nombresDe(u, primero(dists).codigo) : null
}

/** La capital de un departamento (`XX0101`), para proponer provincia y distrito al elegir solo el departamento. */
export const capitalDe = (u: Ubigeos, departamento: string) => {
  const dep = departamentoDe(u, departamento)
  return dep ? nombresDe(u, `${dep.codigo}0101`) : { departamento, provincia: '', distrito: '' }
}
