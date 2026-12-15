import { Component, OnInit, inject, signal, computed } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import * as XLSX from 'xlsx';
import { SearchableSelectComponent, SearchableSelectOption } from '../../shared/components/searchable-select/searchable-select.component';
import { UnitepcGatewayService } from '../../core/services/unitepc-gateway.service';
import { AuthService } from '../../core/services/auth.service';
import { RolExamenPersistedItem } from '../../core/services/evaluaciones-db.service';
import { EvaluacionesStorageService } from '../../core/services/evaluaciones-storage.service';
import { BranchOffice, Career, Course, GroupItem } from '../../core/models/unitepc-gateway.models';
import {
  RolExamenCreateRequest,
  RolExamenResponse,
  RolExamenService,
  EstudianteRezagadoDto
} from '../../core/services/rol-examen.service';
import { ConfiguracionEvaluacionesService } from '../../core/services/configuracion-evaluaciones.service';
import { UiFeedbackService } from '../../core/services/ui-feedback.service';
import { catchError, firstValueFrom, forkJoin, from, map, mergeMap, of, toArray } from 'rxjs';
import { SolicitudModificacionService } from '../../core/services/solicitud-modificacion.service';
import { SolicitudModificacionResponse } from '../../core/models/solicitud-modificacion.models';
import { AgendarReprogramacionModalComponent } from '../../shared/components/agendar-reprogramacion-modal/agendar-reprogramacion-modal.component';

export type RolExamenItem = RolExamenPersistedItem;

type SeveridadAdvertenciaHorario = 'AMARILLA' | 'ROJA';

interface AdvertenciaHorarioImportacion {
  severidad: SeveridadAdvertenciaHorario;
  fila: number;
  materia: string;
  grupo: string;
  tipo: string;
  mensaje: string;
}

interface AdvertenciaProgramacionImportacion {
  fila: number;
  materia: string;
  grupo: string;
  tipo: string;
  mensaje: string;
}

interface InstanciaImportacionItem {
  fila: number;
  item: RolExamenItem;
}

/**
 * Componente: Rol de Exámenes (Persistente en Base de Datos de Evaluaciones)
 * @author Ariel Camara / XpertiFlow
 */
@Component({
  selector: 'sea-rol-examenes',
  standalone: true,
  imports: [CommonModule, FormsModule, SearchableSelectComponent, AgendarReprogramacionModalComponent],
  template: `
    <div class="space-y-6">
      
      <!-- Cabecera Oficial de Rol de Exámenes -->
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div class="flex items-center gap-2.5">
            <div class="h-10 w-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center border border-amber-200 shadow-2xs">
              <i class="pi pi-calendar-plus text-xl"></i>
            </div>
            <div>
              <h2 class="text-2xl font-black tracking-tight text-foreground">Rol de Exámenes</h2>
            </div>
          </div>
          <p class="text-xs text-muted-foreground mt-1">
            Programación y calendarización de exámenes por carrera y gestión académica (Persistente en Base de Datos).
          </p>
        </div>

        <div class="flex items-center justify-end gap-2.5 flex-wrap">
          @if (esVicerrector()) {
            @if (puedeEditarRolesVicerrector()) {
              <span class="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-[10px] font-black uppercase tracking-wide text-indigo-800">
                <i class="pi pi-shield"></i> Gestión Vicerrectorado (Edición Habilitada)
              </span>
            } @else {
              <span class="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-slate-100 dark:bg-slate-800 dark:border-slate-700 px-3 py-2 text-[10px] font-black uppercase tracking-wide text-slate-700 dark:text-slate-300">
                <i class="pi pi-lock"></i> Vicerrectorado (Solo Lectura)
              </span>
            }

            @if (solicitudesPendientesVicerrector().length > 0) {
              <button 
                (click)="abrirBandejaVicerrector()"
                class="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-500 hover:bg-amber-600 text-white px-3 py-2 text-[10px] font-black uppercase tracking-wide cursor-pointer shadow-sm transition-transform hover:scale-102">
                <i class="pi pi-bell animate-bounce text-xs"></i>
                <span>{{ solicitudesPendientesVicerrector().length }} Solicitudes por Aprobar</span>
              </button>
            }
          }
          @if (esAdministrador()) {
              <!-- Acciones de gestión reservadas exclusivamente al Administrador del Sistema -->
              <button
                (click)="abrirModalReprogramarRango()"
                class="bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs py-2.5 px-4 rounded-xl flex items-center gap-2 shadow-xs transition-transform hover:scale-102 cursor-pointer">
                <i class="pi pi-calendar-plus"></i>
                <span>Reprogramar por Rango (Suspensión)</span>
              </button>

              <button
                (click)="abrirModalSubirExcel()"
                class="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs py-2.5 px-4 rounded-xl flex items-center gap-2 shadow-xs transition-transform hover:scale-102 cursor-pointer">
                <i class="pi pi-file-excel"></i>
                <span>Subir Excel</span>
              </button>
            }

          @if (puedeVerBotonSubirInstancias()) {
            <button
              (click)="abrirModalSubirInstancias()"
              class="bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs py-2.5 px-4 rounded-xl flex items-center gap-2 shadow-xs transition-transform hover:scale-102 cursor-pointer">
              <i class="pi pi-calendar-plus"></i>
              <span>Subir 2da Instancia</span>
            </button>
          }

          @if (puedeVerBotonProgramarSegundaInstancia()) {
            <button
              (click)="abrirModalSegundaInstanciaIndividual()"
              class="bg-fuchsia-600 hover:bg-fuchsia-700 text-white font-bold text-xs py-2.5 px-4 rounded-xl flex items-center gap-2 shadow-xs transition-transform hover:scale-102 cursor-pointer">
              <i class="pi pi-calendar-plus"></i>
              <span>Programar 2da Instancia</span>
            </button>
          }

          @if (puedeVerBotonAnadirExamen()) {
            <button
              (click)="abrirModalAnadirManual()"
              class="bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs py-2.5 px-4 rounded-xl flex items-center gap-2 shadow-xs transition-transform hover:scale-102 cursor-pointer">
              <i class="pi pi-plus"></i>
              <span>Añadir Examen al Rol de Examen</span>
            </button>
          }
        </div>
      </div>

      <!-- Barra de Filtros Reactiva con Signals -->
      <div class="bg-card border border-border rounded-xl p-5 shadow-xs space-y-4">
        
        <!-- Fila 1 de Filtros Principales (5 Filtros) -->
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          
          <!-- Sede (Desde SEA Gateway) -->
          <div>
            <label class="block text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground mb-1 flex items-center gap-1">
              <i class="pi pi-building text-primary text-[10px]"></i> Sede
            </label>
            <select 
              [ngModel]="sedeSeleccionada()?.code"
              (ngModelChange)="onSedeChange($event)"
              class="w-full bg-muted/70 border border-border rounded-xl px-3 py-2 text-xs font-bold text-foreground outline-none cursor-pointer focus:border-primary">
              @for (sede of sedes(); track sede.branchOfficeId) {
                <option [value]="sede.code">{{ sede.name }} ({{ sede.code }})</option>
              }
            </select>
          </div>

          <!-- Carrera (Desde SEA Gateway) -->
          <div>
            <label class="block text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground mb-1 flex items-center gap-1">
              <i class="pi pi-graduation-cap text-primary text-[10px]"></i> Carrera
            </label>
            <select 
              [ngModel]="todasCarrerasSeleccionadas() ? carreraTodasCodigo : (carreraSeleccionada()?.careerCode || '')"
              (ngModelChange)="onCarreraChange($event)"
              [disabled]="cargandoCarreras()"
              class="w-full bg-muted/70 border border-border rounded-xl px-3 py-2 text-xs font-bold text-foreground outline-none cursor-pointer focus:border-primary disabled:opacity-50">
              @if (puedeListarTodasLasCarreras()) {
                <option [value]="carreraTodasCodigo">Todas las carreras de la sede</option>
              }
              @for (carrera of carreras(); track carrera.careerId) {
                <option [value]="carrera.careerCode">{{ carrera.careerName }} ({{ carrera.careerCode }})</option>
              }
            </select>
          </div>

          <!-- Semestre -->
          <div>
            <label class="block text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground mb-1 flex items-center gap-1">
              <i class="pi pi-sort-numeric-up text-primary text-[10px]"></i> Semestre
            </label>
            <select 
              [ngModel]="filtroSemestre()"
              (ngModelChange)="filtroSemestre.set($event)"
              class="w-full bg-muted/70 border border-border rounded-xl px-3 py-2 text-xs font-bold text-foreground outline-none cursor-pointer focus:border-primary">
              <option value="Todos">Todos los Semestres</option>
              @for (sem of semestresDisponibles(); track sem) {
                <option [value]="sem">Semestre {{ sem }}°</option>
              }
            </select>
          </div>

          <!-- Tipo de Evaluación -->
          <div>
            <label class="block text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground mb-1 flex items-center gap-1">
              <i class="pi pi-bookmark text-primary text-[10px]"></i> Tipo de Evaluación
            </label>
            <select 
              [ngModel]="filtroTipo()"
              (ngModelChange)="filtroTipo.set($event)"
              class="w-full bg-muted/70 border border-border rounded-xl px-3 py-2 text-xs font-bold text-foreground outline-none cursor-pointer focus:border-primary">
              <option value="Todos">Todos los Tipos</option>
              <option value="1er Parcial">1er Parcial</option>
              <option value="2do Parcial">2do Parcial</option>
              <option value="Final">Examen Final</option>
              <option value="2da Instancia">2da Instancia</option>
            </select>
          </div>

          <!-- Modalidad de Examen -->
          <div>
            <label class="block text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground mb-1 flex items-center gap-1">
              <i class="pi pi-desktop text-primary text-[10px]"></i> Modalidad
            </label>
            <select 
              [ngModel]="filtroModalidad()"
              (ngModelChange)="filtroModalidad.set($event)"
              class="w-full bg-muted/70 border border-border rounded-xl px-3 py-2 text-xs font-bold text-foreground outline-none cursor-pointer focus:border-primary">
              <option value="Todos">Todas las Modalidades</option>
              <option value="PRESENCIAL_CARTILLA">Con Cartilla</option>
              <option value="PRESENCIAL_SIN_CARTILLA">Sin Cartilla</option>
              <option value="VIRTUAL">Virtual</option>
            </select>
          </div>

        </div>

        <!-- Fila 2: Gestor de Rango de Fechas (Default Vacío) & Buscador Instantáneo -->
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-border">
          
          <!-- Fecha Desde -->
          <div>
            <label class="block text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground mb-1 flex items-center gap-1">
              <i class="pi pi-calendar text-primary text-[10px]"></i> Fecha Desde (Opcional)
            </label>
            <input 
              type="date" 
              min="2020-01-01"
              max="2099-12-31"
              [ngModel]="filtroFechaDesde()"
              (ngModelChange)="filtroFechaDesde.set($event)"
              class="w-full bg-muted/70 border border-border rounded-xl px-3 py-2 text-xs font-bold text-foreground outline-none focus:border-primary">
          </div>

          <!-- Fecha Hasta -->
          <div>
            <label class="block text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground mb-1 flex items-center gap-1">
              <i class="pi pi-calendar text-primary text-[10px]"></i> Fecha Hasta (Opcional)
            </label>
            <div class="flex items-center gap-1.5">
              <input 
                type="date" 
                min="2020-01-01"
                max="2099-12-31"
                [ngModel]="filtroFechaHasta()"
                (ngModelChange)="filtroFechaHasta.set($event)"
                class="w-full bg-muted/70 border border-border rounded-xl px-3 py-2 text-xs font-bold text-foreground outline-none focus:border-primary">
              @if (filtroFechaDesde() || filtroFechaHasta()) {
                <button 
                  (click)="limpiarRangoFechas()"
                  title="Limpiar rango de fechas"
                  class="bg-muted hover:bg-rose-50 text-rose-600 border border-border p-2 rounded-xl text-xs transition-colors shrink-0 cursor-pointer">
                  <i class="pi pi-filter-slash"></i>
                </button>
              }
            </div>
          </div>

          <!-- Buscador Reactivo Instantáneo -->
          <div class="lg:col-span-2">
            <label class="block text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground mb-1 flex items-center gap-1">
              <i class="pi pi-search text-primary text-[10px]"></i> Búsqueda en Vivo
            </label>
            <div class="relative w-full">
              <input 
                type="text" 
                [ngModel]="busquedaMateria()" 
                (ngModelChange)="busquedaMateria.set($event)"
                placeholder="Buscar por materia, código oficial, docente o aula..."
                class="w-full bg-muted/70 border border-border rounded-xl pl-9 pr-8 py-2 text-xs font-medium text-foreground outline-none focus:border-primary shadow-2xs">
              <i class="pi pi-search absolute left-3 top-2.5 text-muted-foreground text-xs"></i>
              @if (busquedaMateria()) {
                <button (click)="busquedaMateria.set('')" class="absolute right-3 top-2.5 text-muted-foreground hover:text-foreground text-xs cursor-pointer">
                  <i class="pi pi-times"></i>
                </button>
              }
            </div>
          </div>

        </div>

        <div class="pt-2 border-t border-border flex flex-wrap items-center justify-between gap-2">
          <div class="flex items-center gap-2">
            <button
              type="button"
              (click)="soloConRezagados.set(!soloConRezagados())"
              [class]="soloConRezagados() ? 'bg-amber-600 text-white border-amber-600 font-black shadow-2xs' : 'bg-amber-50 text-amber-900 border-amber-200 hover:bg-amber-100 font-bold'"
              class="px-3.5 py-1.5 rounded-xl border text-xs transition-all cursor-pointer inline-flex items-center gap-1.5"
              title="Mostrar únicamente asignaturas con estudiantes reprogramados">
              <i class="pi pi-user-plus text-xs"></i>
              <span>Solo con Reprogramados</span>
              @if (totalExamenesConRezagados() > 0) {
                <span class="px-1.5 py-0.2 rounded-full text-[10px] font-black"
                      [class]="soloConRezagados() ? 'bg-white/25 text-white' : 'bg-amber-200 text-amber-950'">
                  {{ totalExamenesConRezagados() }}
                </span>
              }
            </button>
          </div>
          @if (soloConRezagados()) {
            <span class="text-[11px] text-amber-800 font-bold">
              Mostrando {{ examenesFiltrados().length }} asignatura(s) con estudiantes reprogramados. Haz clic en el badge para ver el detalle.
            </span>
          }
        </div>

      </div>

      <!-- Tabla Oficial de Rol de Exámenes -->
      <div class="bg-card border border-border rounded-xl shadow-xs overflow-hidden">
        
        <!-- Indicador de Carga -->
        @if (cargando() || cargandoRoles()) {
          <div class="p-16 flex flex-col items-center justify-center text-muted-foreground gap-3">
            <i class="pi pi-spin pi-spinner text-3xl text-primary"></i>
            <span class="text-xs font-bold">Cargando información académica...</span>
          </div>
        } @else if (examenesFiltrados().length === 0) {
          
          <!-- Estado Vacío Limpio -->
          <div class="p-16 text-center space-y-4">
            <div class="h-16 w-16 rounded-2xl bg-muted text-muted-foreground/60 flex items-center justify-center mx-auto text-2xl border border-border">
              <i class="pi pi-calendar"></i>
            </div>
            
            <div class="max-w-md mx-auto space-y-1">
              <h3 class="text-sm font-black text-foreground">No hay exámenes programados en el rol de examen</h3>
              <p class="text-xs text-muted-foreground">
                El rol de examen está vacío (0 exámenes). Si tampoco aparecen carreras, verifica que el administrador haya asignado el alcance académico del director.
              </p>
            </div>

            @if (puedeVerBotonAnadirExamen()) {
              <div class="flex items-center justify-center gap-3 pt-2">
                <button 
                  (click)="abrirModalAnadirManual()"
                  class="bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs py-2.5 px-4 rounded-xl flex items-center gap-2 shadow-xs transition-colors cursor-pointer">
                  <i class="pi pi-plus"></i>
                  <span>Añadir Examen al Rol de Examen</span>
                </button>

                @if (esAdministrador()) {
                  <button 
                    (click)="abrirModalSubirExcel()"
                    class="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs py-2.5 px-4 rounded-xl flex items-center gap-2 shadow-xs transition-colors cursor-pointer">
                    <i class="pi pi-file-excel"></i>
                    <span>Importar Excel</span>
                  </button>
                }
              </div>
            }
          </div>

        } @else {
          <!-- Barra horizontal fija junto a la cabecera; se mantiene sincronizada con la tabla. -->
          <div #rolesTablaViewport class="roles-tabla-viewport max-h-[calc(100vh-19rem)] overflow-auto"
            (scroll)="rolesTablaScrollSuperior.scrollLeft = $any($event.target).scrollLeft">
            <div #rolesTablaScrollSuperior class="roles-tabla-scroll-superior sticky top-0 z-20 overflow-x-auto rounded-t-xl border border-border/60 bg-muted/20"
              (scroll)="rolesTablaViewport.scrollLeft = $any($event.target).scrollLeft">
              <div class="h-3 min-w-[1450px]"></div>
            </div>
            <table class="roles-tabla w-full min-w-[1450px] text-left border-collapse text-xs">
              <thead>
                <tr class="bg-muted/40 border-b border-border text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground">
                  <th class="p-3.5">Código</th>
                  <th class="p-3.5 min-w-[200px]">Materia Oficial</th>
                  <th class="p-3.5 text-center">Sem.</th>
                  <th class="p-3.5 text-center">Grupo</th>
                  <th class="p-3.5">Docente Titular</th>
                  <th class="p-3.5 text-center">Tipo</th>
                  <th class="p-3.5 text-center">Versión</th>
                  <th class="p-3.5 text-center">Modalidad</th>
                  <th class="p-3.5 text-center">Estado</th>
                  <th class="p-3.5">Fecha Examen</th>
                  <th class="p-3.5">Horario & Aula</th>
                  <th class="p-3.5 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-border">
                @for (row of examenesFiltrados(); track row.id) {
                  <tr class="hover:bg-muted/20 transition-colors">
                    
                    <!-- Código -->
                    <td class="p-3.5 font-mono font-black text-primary">
                      {{ row.codigo }}
                    </td>

                    <!-- Materia -->
                    <td class="p-3.5 font-black text-foreground uppercase tracking-tight">
                      <div>{{ row.materia }}</div>
                      @if (row.tieneRezagados) {
                        <button
                          type="button"
                          (click)="abrirModalDetalleRezagados(row)"
                          class="mt-1 inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 hover:bg-amber-100 px-2 py-0.5 text-[9px] font-black uppercase text-amber-900 cursor-pointer transition-colors"
                          title="Ver nómina de estudiantes con examen reprogramado">
                          <i class="pi pi-users text-[9px] text-amber-700"></i>
                          <span>{{ row.cantidadRezagados || 1 }} {{ (row.cantidadRezagados || 1) === 1 ? 'Reprogramado' : 'Reprogramados' }}</span>
                        </button>
                      }
                      @if ((row.cantidadReprogramadosAgendados || 0) > 0) {
                        <button
                          type="button"
                          (click)="abrirModalAgendarReprogramacion(row)"
                          class="mt-1 ml-1 inline-flex items-center gap-1 rounded-full border border-sky-300 bg-sky-50 hover:bg-sky-100 px-2 py-0.5 text-[9px] font-black uppercase text-sky-900 cursor-pointer transition-colors"
                          title="Ver o editar convocatoria reprogramada agendada">
                          <i class="pi pi-calendar-clock text-[9px] text-sky-700"></i>
                          <span>Agenda: {{ row.proximaFechaReprogramada }} ({{ row.cantidadReprogramadosAgendados }})</span>
                        </button>
                      }
                    </td>

                    <!-- Semestre Badge Cuadrado Teal -->
                    <td class="p-3.5 text-center">
                      <span class="bg-teal-600 text-white font-black font-mono text-[10px] px-2 py-0.5 rounded-md shadow-2xs">
                        {{ row.semestre }}°
                      </span>
                    </td>

                    <!-- Grupo -->
                    <td class="p-3.5 text-center font-mono font-bold text-foreground">
                      {{ row.grupo }}
                    </td>

                    <!-- Docente Titular -->
                    <td class="p-3.5">
                      <div class="font-bold text-foreground truncate max-w-[170px]">{{ row.docenteNombre }}</div>
                      @if (row.docenteCI) {
                        <div class="text-[10px] font-mono text-muted-foreground">CI: {{ row.docenteCI }}</div>
                      }
                    </td>

                    <!-- Tipo (Píldora Azul) -->
                    <td class="p-3.5 text-center">
                      <span class="bg-blue-600 text-white font-black text-[10px] px-2.5 py-0.5 rounded-full uppercase shadow-2xs">
                        {{ row.tipo }}
                      </span>
                    </td>

                    <!-- Versión del examen -->
                    <td class="p-3.5 text-center">
                      <span class="bg-slate-100 text-slate-700 border border-slate-200 font-black text-[10px] px-2.5 py-0.5 rounded-full">
                        V{{ row.version || 1 }}
                      </span>
                    </td>

                    <!-- Modalidad -->
                    <td class="p-3.5 text-center">
                      @if (row.modalidad === 'VIRTUAL') {
                        <span class="bg-purple-50 text-purple-700 border border-purple-200 text-[10px] font-black px-2.5 py-0.5 rounded-full inline-flex items-center gap-1">
                          <i class="pi pi-desktop text-[9px]"></i> Virtual
                        </span>
                      } @else if (row.modalidad === 'PRESENCIAL_SIN_CARTILLA' || !row.conCartilla) {
                        <span class="bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold px-2 py-0.5 rounded-full inline-flex items-center gap-1">
                          <i class="pi pi-file text-[9px]"></i> Sin Cartilla
                        </span>
                      } @else {
                        <span class="bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-black px-2 py-0.5 rounded-full inline-flex items-center gap-1">
                          <i class="pi pi-file-check text-[9px]"></i> Con Cartilla
                        </span>
                      }
                    </td>

                    <!-- Estado -->
                    <td class="p-3.5 text-center">
                      <span [class]="getEstadoBadgeClass(row.estado)" class="text-[10px] font-black px-2.5 py-0.5 rounded-full uppercase shadow-2xs">
                        {{ getEstadoLabel(row) }}
                      </span>
                    </td>

                    <!-- Fecha de Examen -->
                    <td class="p-3.5" [title]="getDetalleHorarioFila(row)">
                      @if (row.fechaDisplay && row.fechaDisplay !== 'Por Programar') {
                        <div class="flex items-center gap-1.5 font-mono font-bold text-foreground">
                          <i class="pi pi-calendar text-[11px] text-primary"></i>
                          <span>{{ row.fechaDisplay }}</span>
                          <i class="pi pi-info-circle text-[10px]"
                            [class.text-rose-600]="getAdvertenciaHorarioFila(row) === 'ROJA'"
                            [class.text-amber-500]="getAdvertenciaHorarioFila(row) === 'AMARILLA'"
                            [class.text-emerald-600]="!getAdvertenciaHorarioFila(row)"
                            [attr.aria-label]="getDetalleHorarioFila(row)"></i>
                        </div>
                        <span class="text-[10px] text-muted-foreground font-medium">{{ row.dia }} (Sem {{ row.semana }})</span>
                      } @else {
                        @if (puedeVerBotonEditar(row)) {
                          <button 
                            (click)="abrirModalEditar(row)"
                            [disabled]="!puedeEditar(row)"
                            [title]="getTooltipEditar(row)"
                            class="inline-flex items-center gap-1 text-[10px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-md hover:bg-amber-100 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed">
                            <i class="pi pi-calendar-plus text-[9px]"></i>
                            <span>Por Programar</span>
                          </button>
                        } @else {
                          <span class="inline-flex items-center gap-1 text-[10px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-md opacity-60">
                            <i class="pi pi-calendar text-[9px]"></i>
                            <span>Por Programar</span>
                          </span>
                        }
                      }
                    </td>

                    <!-- Horario & Aula -->
                    <td class="p-3.5">
                      <div class="flex items-center gap-1.5 font-mono font-bold text-foreground">
                        <i class="pi pi-clock text-[10px] text-muted-foreground"></i>
                        <span>{{ row.horario }}</span>
                      </div>
                      <div class="text-[10px] text-primary font-bold truncate max-w-[150px]">
                        {{ row.aula }} · {{ row.campus }}
                      </div>
                    </td>

                    <!-- Acciones -->
                    <td class="p-3.5 text-right">
                      <div class="inline-flex items-center gap-1.5">
                        @if (tieneSolicitudPendiente(row)) {
                          <button 
                            (click)="verDetalleSolicitud(getSolicitudPendiente(row)!)"
                            class="inline-flex items-center gap-1 text-[10px] font-bold text-amber-800 bg-amber-50 border border-amber-300 hover:bg-amber-100 px-2 py-1 rounded-md shadow-xs cursor-pointer transition-colors"
                            title="Solicitud de reprogramación pendiente de revisión en Vicerrectorado. Haz click para ver detalles.">
                            <i class="pi pi-clock text-[9px] text-amber-600 animate-pulse"></i>
                            <span>En Revisión</span>
                          </button>
                        } @else if (puedeSolicitarModificacion(row)) {
                          <button 
                            (click)="abrirModalSolicitar(row)"
                            title="Solicitar reprogramación de fecha, horario o modalidad a Vicerrectorado"
                            class="text-amber-700 hover:bg-amber-100/70 border border-amber-300/80 bg-amber-50/80 px-2 py-1 rounded-lg transition-colors cursor-pointer text-xs inline-flex items-center gap-1">
                            <i class="pi pi-calendar-plus text-xs text-amber-600"></i>
                            <span class="text-[10px] font-bold">Solicitar Cambio</span>
                          </button>
                        }

                        @if (puedeAgendarReprogramacion(row)) {
                          <button
                            type="button"
                            (click)="abrirModalAgendarReprogramacion(row)"
                            title="Agendar fecha, hora y estudiantes para examen reprogramado"
                            class="text-amber-800 hover:bg-amber-100 border border-amber-300 bg-amber-50 px-2 py-1 rounded-lg transition-colors cursor-pointer text-xs inline-flex items-center gap-1">
                            <i class="pi pi-calendar-clock text-xs text-amber-700"></i>
                            <span class="text-[10px] font-bold">Agendar Reprog.</span>
                          </button>
                        }

                        @if (puedeVerBotonEditar(row)) {
                          <button 
                            (click)="abrirModalEditar(row)"
                            [disabled]="!puedeEditar(row)"
                            [title]="getTooltipEditar(row)"
                            class="text-blue-600 hover:bg-blue-50 p-1.5 rounded-lg transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed">
                            <i class="pi pi-pencil text-xs"></i>
                          </button>
                          
                          <button 
                            (click)="eliminarExamen(row)"
                            [disabled]="!puedeEliminar(row)"
                            title="Eliminar del rol de examen"
                            class="text-rose-600 hover:bg-rose-50 p-1.5 rounded-lg transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed">
                            <i class="pi pi-trash text-xs"></i>
                          </button>
                        } @else if (!puedeSolicitarModificacion(row) && !tieneSolicitudPendiente(row) && !puedeAgendarReprogramacion(row)) {
                          <span class="text-[10px] font-bold text-muted-foreground/60 italic px-1">Solo lectura</span>
                        }
                      </div>
                    </td>

                  </tr>
                }
              </tbody>
            </table>
          </div>

          <div class="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-border pt-2 text-[10px] text-muted-foreground">
            <span class="inline-flex items-center gap-1.5"><i class="pi pi-circle-fill text-[7px] text-amber-500"></i> Amarillo: grupo que no corresponde a una clase teórica TA.</span>
            <span class="inline-flex items-center gap-1.5"><i class="pi pi-circle-fill text-[7px] text-rose-500"></i> Rojo: fecha u hora fuera del horario oficial.</span>
          </div>

          <!-- Barra inferior de Conteo -->
          <div class="p-3.5 border-t border-border bg-muted/20 flex items-center justify-between text-xs text-muted-foreground font-bold">
            <span>Total exámenes programados: {{ examenesFiltrados().length }}</span>
            <div class="flex items-center gap-3">
              @if (esAdministrador()) {
                <button 
                  (click)="vaciarRol()" 
                  title="Eliminar todos los exámenes PROGRAMADOS visibles"
                  class="text-xs text-rose-600 hover:text-rose-700 font-bold flex items-center gap-1 cursor-pointer">
                  <i class="pi pi-trash text-xs"></i>
                  <span>Vaciar Rol de Examen</span>
                </button>
              }
              <span class="font-mono text-primary">Guardado en BD · Sincronizado con el servicio institucional</span>
            </div>
          </div>
        }
      </div>

      <!-- MODAL 1: SUBIR EXCEL DE ROL DE EXÁMENES (REAL CON XLSX) -->
      @if (dialogSubirExcel()) {
        <div class="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-start sm:items-center justify-center overflow-y-auto p-4 z-50 animate-fade-in">
          <div class="bg-card border border-border rounded-2xl max-w-lg max-h-[calc(100vh-2rem)] overflow-y-auto w-full p-6 shadow-2xl space-y-4 animate-scale-in">
            
            <div class="flex items-start justify-between border-b border-border pb-3">
              <div class="flex items-center gap-2.5">
                <div class="h-9 w-9 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center">
                  <i class="pi pi-file-excel text-base"></i>
                </div>
                <div>
                  <h3 class="text-sm font-black text-foreground">Importar Rol de Exámenes desde Excel</h3>
                  <p class="text-xs text-muted-foreground">Formato oficial institucional de programación (.xlsx, .xls)</p>
                </div>
              </div>

              <button (click)="cerrarModalSubirExcel()" class="text-muted-foreground hover:text-foreground text-sm cursor-pointer">
                <i class="pi pi-times"></i>
              </button>
            </div>

            <!-- Zona de Carga Real con Input File -->
            <label class="border-2 border-dashed border-border hover:border-emerald-600 rounded-xl p-6 text-center space-y-2 bg-muted/20 hover:bg-muted/40 transition-all cursor-pointer block">
              <input type="file" (change)="onArchivoExcelSeleccionado($event)" accept=".xlsx, .xls" class="hidden">
              <i class="pi pi-cloud-upload text-3xl text-emerald-600"></i>
              <div>
                <div class="text-xs font-bold text-foreground">
                  {{ excelCargadoNombre() || 'Haz clic aquí para seleccionar el archivo Excel (.xlsx)' }}
                </div>
                    <p class="text-[10px] text-muted-foreground mt-1">Hoja “Rol de Examenes”, desde la fila 12: exámenes de 1er Parcial, 2do Parcial y Final. Las instancias se cargan desde su botón exclusivo.</p>
              </div>

              @if (excelCargadoNombre()) {
                <span class="inline-flex items-center gap-1 bg-emerald-50 text-emerald-700 border border-emerald-200 px-2.5 py-0.5 rounded-full text-xs font-bold mt-2">
                  <i class="pi pi-check text-xs"></i> {{ excelItemsImportados().length }} registros leídos correctamente
                </span>
              }
            </label>

            @if (excelErroresImportacion().length > 0) {
              <div class="rounded-xl border border-rose-200 bg-rose-50 p-3 text-[11px] text-rose-800">
                <div class="font-black mb-1">Registros rechazados por no coincidir con datos oficiales:</div>
                <ul class="list-disc pl-4 space-y-0.5 max-h-32 overflow-y-auto">
                  @for (error of excelErroresImportacion(); track error) {
                    <li>{{ error }}</li>
                  }
                </ul>
              </div>
            }

            @if (excelAdvertenciasProgramacion().length > 0) {
              <div class="rounded-xl border border-orange-200 bg-orange-50 p-3 text-[11px] text-orange-950 space-y-2">
                <div class="flex items-center gap-2 font-black text-orange-900">
                  <i class="pi pi-calendar-times"></i>
                  <span>Programaciones existentes</span>
                  <span class="ml-auto rounded-full bg-white/70 px-2 py-0.5 font-mono text-[10px]">
                    {{ excelAdvertenciasProgramacion().length }}
                  </span>
                </div>
                <p class="text-[10px] leading-relaxed text-orange-900/80">
                  Las programaciones en estado PROGRAMADO o VALIDADO se actualizarán con la fecha y horario del Excel. Las que ya avanzaron en el flujo se conservarán sin cambios.
                </p>
                <div class="max-h-40 space-y-1.5 overflow-y-auto pr-1">
                  @for (advertencia of excelAdvertenciasProgramacion(); track advertencia.fila + '-' + advertencia.tipo + '-' + advertencia.grupo) {
                    <div class="rounded-lg border border-orange-300 bg-white/70 px-2.5 py-2 leading-relaxed">
                      <strong>Fila {{ advertencia.fila }} · {{ advertencia.materia }} · {{ advertencia.grupo }} · {{ advertencia.tipo }}:</strong>
                      {{ advertencia.mensaje }}
                    </div>
                  }
                </div>
              </div>
            }

            @if (excelAdvertenciasHorario().length > 0) {
              <div class="rounded-xl border border-amber-200 bg-amber-50/80 p-3 text-[11px] text-amber-950 space-y-2">
                <div class="flex items-center gap-2 font-black text-amber-900">
                  <i class="pi pi-exclamation-triangle"></i>
                  <span>Advertencias de fecha, hora y tipo de clase</span>
                  <span class="ml-auto rounded-full bg-white/70 px-2 py-0.5 font-mono text-[10px]">
                    {{ excelAdvertenciasHorario().length }}
                  </span>
                </div>
                <p class="text-[10px] leading-relaxed text-amber-900/80">
                  Estas observaciones no impiden cargar el rol. Verifica especialmente las advertencias rojas antes de confirmar la programación.
                </p>
                <div class="max-h-40 space-y-1.5 overflow-y-auto pr-1">
                  @for (advertencia of excelAdvertenciasHorario(); track advertencia.fila + '-' + advertencia.tipo + '-' + advertencia.mensaje) {
                    <div class="flex items-start gap-2 rounded-lg border bg-white/70 px-2.5 py-2"
                      [class.border-amber-300]="advertencia.severidad === 'AMARILLA'"
                      [class.border-rose-300]="advertencia.severidad === 'ROJA'">
                      <span class="mt-0.5 shrink-0 rounded px-1.5 py-0.5 text-[9px] font-black"
                        [class.bg-amber-100]="advertencia.severidad === 'AMARILLA'"
                        [class.text-amber-800]="advertencia.severidad === 'AMARILLA'"
                        [class.bg-rose-100]="advertencia.severidad === 'ROJA'"
                        [class.text-rose-800]="advertencia.severidad === 'ROJA'">
                        {{ advertencia.severidad === 'AMARILLA' ? 'AMARILLA' : 'ROJA' }}
                      </span>
                      <span class="min-w-0 leading-relaxed">
                        <strong>Fila {{ advertencia.fila }} · {{ advertencia.materia }} · {{ advertencia.grupo }} · {{ advertencia.tipo }}:</strong>
                        {{ advertencia.mensaje }}
                      </span>
                    </div>
                  }
                </div>
                <div class="flex flex-wrap gap-x-4 gap-y-1 border-t border-amber-200 pt-2 text-[10px] text-amber-900/80">
                  <span><i class="pi pi-circle-fill mr-1 text-[7px] text-amber-500"></i>Amarillo: grupo que no es clase teórica TA.</span>
                  <span><i class="pi pi-circle-fill mr-1 text-[7px] text-rose-500"></i>Rojo: fecha o hora fuera del horario oficial.</span>
                </div>
              </div>
            }

            @if (cargando()) {
              <div class="rounded-xl border border-primary/30 bg-primary/5 p-3 text-xs font-bold text-primary flex items-center gap-2">
                <i class="pi pi-spin pi-spinner"></i>
                <span>Procesando la carga de roles. No cierres esta ventana…</span>
              </div>
            }

            <div class="sticky bottom-0 flex justify-end gap-2 bg-card pt-3 border-t border-border">
              <button (click)="cerrarModalSubirExcel()" class="px-4 py-2 rounded-xl border border-border text-xs font-bold text-muted-foreground cursor-pointer">Cancelar</button>
              <button 
                [disabled]="excelItemsImportados().length === 0 || cargando()"
                (click)="procesarImportacionExcel()"
                class="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer">
                @if (cargando()) { <i class="pi pi-spin pi-spinner mr-1"></i> Procesando... } @else { Importar al Rol de Examen }
              </button>
            </div>

          </div>
        </div>
      }

      <!-- MODAL 2: SUBIR ÚNICAMENTE 2DA INSTANCIA -->
      @if (dialogSubirInstancias()) {
        <div class="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-start sm:items-center justify-center overflow-y-auto p-4 z-50 animate-fade-in">
          <div class="bg-card border border-border rounded-2xl max-w-lg max-h-[calc(100vh-2rem)] overflow-y-auto w-full p-6 shadow-2xl space-y-4 animate-scale-in">
            <div class="flex items-start justify-between border-b border-border pb-3">
              <div class="flex items-center gap-2.5">
                <div class="h-9 w-9 rounded-xl bg-rose-100 text-rose-800 flex items-center justify-center">
                  <i class="pi pi-calendar-plus text-base"></i>
                </div>
                <div>
                  <h3 class="text-sm font-black text-foreground">Subir Rol 2da Instancia</h3>
                  <p class="text-xs text-muted-foreground">Importación exclusiva de fechas y horarios de segunda instancia</p>
                </div>
              </div>
              <button (click)="cerrarModalSubirInstancias()" class="text-muted-foreground hover:text-foreground text-sm cursor-pointer">
                <i class="pi pi-times"></i>
              </button>
            </div>

            <div class="rounded-xl border border-rose-200 bg-rose-50 p-3 text-[11px] text-rose-900">
              <div class="flex items-start gap-2">
                <i class="pi pi-info-circle mt-0.5"></i>
                <p>Descarga la plantilla base, completa los campos obligatorios y vuelve a subirla desde este modal. El archivo registrará solamente roles de <strong>2da Instancia</strong>.</p>
              </div>
            </div>

            <button
              (click)="descargarPlantillaInstancias()"
              class="border border-rose-500 text-rose-600 hover:bg-rose-50 px-3 py-2 rounded-lg text-xs font-black flex items-center gap-2 cursor-pointer">
              <i class="pi pi-download"></i>
              Descargar Excel Base
            </button>

            <div class="rounded-xl border border-border bg-muted/20 p-3 text-[11px] text-muted-foreground">
              <div class="flex items-center gap-2 font-black text-foreground mb-1">
                <i class="pi pi-list text-rose-600"></i>
                Columnas requeridas
              </div>
              <p><strong>Código Materia, Grupo, Semana, Fecha, Hora Inicio, Hora Fin</strong></p>
              <p class="mt-1 text-[10px]">La sede y carrera se toman de los filtros seleccionados en esta pantalla.</p>
            </div>

            <label
              (dragover)="onInstanciasDragOver($event)"
              (dragleave)="onInstanciasDragLeave($event)"
              (drop)="onInstanciasDrop($event)"
              [class.border-rose-500]="instanciasDragActivo()"
              [class.bg-rose-50]="instanciasDragActivo()"
              class="border-2 border-dashed border-border hover:border-rose-500 rounded-xl p-6 text-center space-y-2 bg-muted/20 hover:bg-muted/40 transition-all cursor-pointer block">
              <input type="file" (change)="onArchivoInstanciasSeleccionado($event)" accept=".xlsx, .xls" class="hidden">
              <i class="pi pi-cloud-upload text-3xl text-rose-600"></i>
              <div class="text-xs font-bold text-foreground">
                {{ instanciasCargadasNombre() || 'Arrastra el Excel completado aquí o selecciónalo' }}
              </div>
              <p class="text-[10px] text-muted-foreground">Formato .xlsx o .xls</p>
              @if (instanciasCargadasNombre()) {
                <span class="inline-flex items-center gap-1 bg-emerald-50 text-emerald-700 border border-emerald-200 px-2.5 py-0.5 rounded-full text-xs font-bold mt-2">
                  <i class="pi pi-check text-xs"></i> {{ instanciasItemsImportados().length }} registros listos para subir
                </span>
              }
            </label>

            @if (instanciasErroresImportacion().length > 0) {
              <div class="rounded-xl border border-rose-200 bg-rose-50 p-3 text-[11px] text-rose-800">
                <div class="font-black mb-1">Registros rechazados:</div>
                <ul class="list-disc pl-4 space-y-0.5 max-h-32 overflow-y-auto">
                  @for (error of instanciasErroresImportacion(); track error) {
                    <li>{{ error }}</li>
                  }
                </ul>
              </div>
            }

            @if (instanciasAdvertenciasHorario().length > 0) {
              <div class="rounded-xl border border-amber-200 bg-amber-50/80 p-3 text-[11px] text-amber-950 space-y-2">
                <div class="flex items-center gap-2 font-black text-amber-900">
                  <i class="pi pi-exclamation-triangle"></i>
                  <span>Advertencias de fecha, hora y tipo de clase</span>
                  <span class="ml-auto rounded-full bg-white/70 px-2 py-0.5 font-mono text-[10px]">{{ instanciasAdvertenciasHorario().length }}</span>
                </div>
                <p class="text-[10px] leading-relaxed text-amber-900/80">Estas observaciones no impiden cargar las instancias. Verifica especialmente las advertencias rojas.</p>
                <div class="max-h-40 space-y-1.5 overflow-y-auto pr-1">
                  @for (advertencia of instanciasAdvertenciasHorario(); track advertencia.fila + '-' + advertencia.tipo + '-' + advertencia.mensaje) {
                    <div class="flex items-start gap-2 rounded-lg border bg-white/70 px-2.5 py-2"
                      [class.border-amber-300]="advertencia.severidad === 'AMARILLA'"
                      [class.border-rose-300]="advertencia.severidad === 'ROJA'">
                      <span class="mt-0.5 shrink-0 rounded px-1.5 py-0.5 text-[9px] font-black"
                        [class.bg-amber-100]="advertencia.severidad === 'AMARILLA'"
                        [class.text-amber-800]="advertencia.severidad === 'AMARILLA'"
                        [class.bg-rose-100]="advertencia.severidad === 'ROJA'"
                        [class.text-rose-800]="advertencia.severidad === 'ROJA'">
                        {{ advertencia.severidad === 'AMARILLA' ? 'AMARILLA' : 'ROJA' }}
                      </span>
                      <span class="min-w-0 leading-relaxed"><strong>Fila {{ advertencia.fila }} · {{ advertencia.materia }} · {{ advertencia.grupo }}:</strong> {{ advertencia.mensaje }}</span>
                    </div>
                  }
                </div>
                <div class="flex flex-wrap gap-x-4 gap-y-1 border-t border-amber-200 pt-2 text-[10px] text-amber-900/80">
                  <span><i class="pi pi-circle-fill mr-1 text-[7px] text-amber-500"></i>Amarillo: grupo que no es clase teórica TA.</span>
                  <span><i class="pi pi-circle-fill mr-1 text-[7px] text-rose-500"></i>Rojo: fecha u hora fuera del horario oficial.</span>
                </div>
              </div>
            }

            <div class="sticky bottom-0 flex justify-end gap-2 bg-card pt-3 border-t border-border">
              <button (click)="cerrarModalSubirInstancias()" class="px-4 py-2 rounded-xl border border-border text-xs font-bold text-muted-foreground cursor-pointer">Cancelar</button>
              <button
                [disabled]="instanciasItemsImportados().length === 0 || cargando()"
                (click)="procesarImportacionInstancias()"
                class="px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-black disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer">
                Subir 2da Instancia
              </button>
            </div>
          </div>
        </div>
      }

      <!-- MODAL 3: AÑADIR / EDITAR EXAMEN -->
      @if (dialogFormulario()) {
        <div class="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-fade-in">
          <div class="bg-card border border-border rounded-2xl max-w-lg max-h-[calc(100vh-2rem)] overflow-y-auto w-full p-6 shadow-2xl space-y-4 animate-scale-in">
            
            <!-- Cabecera del Modal -->
            <div class="flex items-start justify-between border-b border-border pb-3">
              <div class="flex items-center gap-2.5">
                <div class="h-9 w-9 rounded-xl bg-blue-100 text-blue-800 flex items-center justify-center">
                  <i class="pi pi-calendar-plus text-base"></i>
                </div>
                <div>
                  <h3 class="text-sm font-black text-foreground">{{ itemEditando() ? 'Editar Programación de Examen' : 'Programar Examen en el Rol de Examen' }}</h3>
                  <p class="text-xs text-muted-foreground">Vinculación institucional y guardado permanente en Base de Datos</p>
                </div>
              </div>

              <button (click)="cerrarModalFormulario()" class="text-muted-foreground hover:text-foreground text-sm cursor-pointer">
                <i class="pi pi-times"></i>
              </button>
            </div>

            @if (esAdministrador() && itemEditando() && itemEditando()!.estado !== 'PROGRAMADO' && itemEditando()!.estado !== 'VALIDADO') {
              <div class="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 flex items-start gap-2.5">
                <i class="pi pi-shield text-amber-600 text-base mt-0.5 shrink-0"></i>
                <div class="space-y-0.5">
                  <p class="font-black text-amber-950">Aviso de Auditoría Oficial (Estado {{ itemEditando()?.estado }}):</p>
                  <p class="text-[11px] leading-relaxed text-amber-900">
                    Como Administrador puedes modificar la fecha de este examen. La operación quedará registrada en la bitácora de auditoría asociada a tu usuario.
                  </p>
                </div>
              </div>
            } @else if (!esAdministrador()) {
              <div class="p-3 bg-purple-50 border border-purple-200 rounded-xl text-xs text-purple-900 flex items-start gap-2.5">
                <i class="pi pi-lock text-purple-600 text-base mt-0.5 shrink-0"></i>
                <div class="space-y-0.5">
                  <p class="font-black text-purple-950">Candado de Seguridad Activo ({{ horasCandado72() }} Horas):</p>
                  <p class="text-[11px] leading-relaxed text-purple-800">
                    Por política institucional, los exámenes deben programarse con al menos {{ horasCandado72() }} horas de anticipación a la fecha y hora seleccionada.
                  </p>
                </div>
              </div>
            }

            <!-- SECCIÓN 1: Selección de Materia y Grupo de SEA -->
            <div class="space-y-3">
              <div>
                <label class="block text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground mb-1 flex items-center gap-1">
                  <i class="pi pi-book text-primary text-[10px]"></i> 1. Asignatura oficial
                </label>
                <sea-searchable-select
                  [options]="materiaOpciones()"
                  [value]="formMateriaObj()?.syllabusCourseId || ''"
                  placeholder="Seleccione una asignatura"
                  searchPlaceholder="Buscar por código o nombre de asignatura..."
                  noResultsText="No se encontraron asignaturas."
                  (valueChange)="onMateriaFormChange($event)">
                </sea-searchable-select>
              </div>

              <!-- Selector de Grupos disponibles de la materia en SEA -->
              @if (formMateriaObj()) {
                <div>
                  <label class="block text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground mb-1 flex items-center gap-1">
                    <i class="pi pi-users text-primary text-[10px]"></i> Grupo / Paralelo Oficial
                  </label>
                  @if (gruposDeMateria().length > 0) {
                    <div class="flex flex-wrap gap-2">
                      @for (grp of gruposDeMateria(); track grp.groupId) {
                        <button
                          type="button"
                          (click)="seleccionarGrupoSEA(grp)"
                          [class]="formGrupoObj()?.groupId === grp.groupId ? 'bg-primary text-white font-black' : 'bg-muted text-foreground border border-border font-bold'"
                          class="px-3 py-1.5 rounded-lg text-xs transition-colors cursor-pointer flex items-center gap-1.5">
                          <i class="pi pi-check-circle text-[10px]" *ngIf="formGrupoObj()?.groupId === grp.groupId"></i>
                          <span>{{ grp.code || 'Grupo' }} ({{ grp.classType || 'TA' }})</span>
                        </button>
                      }
                    </div>
                  } @else if (cargandoGrupoFormulario()) {
                    <div class="rounded-lg border border-dashed border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
                      <i class="pi pi-spin pi-spinner mr-1"></i> Consultando el grupo oficial en SEA...
                    </div>
                  } @else {
                    <div class="rounded-lg border border-dashed border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-700">
                      No se encontró un grupo oficial disponible para esta asignatura.
                    </div>
                  }
                </div>
              }

              <!-- Tarjeta Resumen de Datos Oficiales de SEA (Solo Lectura) -->
              <div class="bg-muted/40 border border-border/80 rounded-xl p-3 text-xs space-y-2">
                <div class="text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground flex items-center justify-between">
                  <span class="flex items-center gap-1 text-primary">
                    <i class="pi pi-verified"></i> Datos sincronizados
                  </span>
                  <span class="font-mono text-muted-foreground">Grupo: {{ formGrupoObj()?.code || (cargandoGrupoFormulario() ? 'Cargando...' : '—') }}</span>
                </div>

                <div class="grid grid-cols-2 gap-2 text-xs">
                  <div>
                    <span class="text-[10px] text-muted-foreground block font-semibold">Docente Titular:</span>
                    <span class="font-bold text-foreground">{{ formGrupoObj()?.teacherName || 'Por designar' }}</span>
                    @if (formGrupoObj()?.teacherIdentityNumber) {
                      <span class="text-[10px] font-mono text-muted-foreground block">CI: {{ formGrupoObj()?.teacherIdentityNumber }}</span>
                    }
                  </div>

                  <div>
                    <span class="text-[10px] text-muted-foreground block font-semibold">Horario & Aula Habitual:</span>
                    <span class="font-mono font-bold text-foreground">{{ getHorarioSEAString() }}</span>
                    <span class="text-[10px] text-primary block font-bold truncate">{{ getAulaSEAString() }}</span>
                  </div>
                </div>
              </div>
            </div>

            <!-- SECCIÓN 2: DATOS FALTANTES QUE SÍ DEBE LLENAR EL USUARIO PARA EL EXAMEN -->
            <div class="border-t border-border pt-3 space-y-3">
              <div class="flex items-center justify-between gap-2">
                <div class="text-[10px] font-extrabold uppercase tracking-wider text-primary flex items-center gap-1">
                  <i class="pi pi-pencil text-[10px]"></i> 2. Parámetros de la Evaluación a Registrar
                </div>
                @if (modoSoloSegundaInstancia()) {
                  <span class="rounded-full bg-rose-100 text-rose-800 border border-rose-200 px-2.5 py-0.5 text-[10px] font-black">
                    Semana 20 · 2da Instancia · Con Cartilla
                  </span>
                }
              </div>

              <div class="grid grid-cols-2 gap-3 text-xs">
                
                <!-- Tipo de Examen -->
                <div>
                  <label class="block font-bold text-muted-foreground mb-1">Tipo de Evaluación</label>
                  <select [(ngModel)]="formTipo" [disabled]="modoSoloSegundaInstancia()" class="w-full bg-muted border border-border rounded-xl px-3 py-2 text-xs font-bold text-foreground outline-none focus:border-primary cursor-pointer disabled:opacity-75 disabled:cursor-not-allowed">
                    <option value="1er Parcial">1er Parcial</option>
                    <option value="2do Parcial">2do Parcial</option>
                    <option value="Final">Examen Final</option>
                    @if (!esDirectorCarrera() || permitirDirectorSegundaInstancia() || itemEditando()?.tipo === '2da Instancia' || modoSoloSegundaInstancia()) {
                      <option value="2da Instancia">2da Instancia</option>
                    }
                  </select>
                </div>

                <!-- Fecha del Examen (Dato Clave Requerido) -->
                <div>
                  <label class="block font-bold text-muted-foreground mb-1">Fecha del Examen *</label>
                  <input 
                    type="date" 
                    [min]="fechaMinimaReprogramacion()"
                    max="2099-12-31"
                    [(ngModel)]="formFecha" 
                    class="w-full bg-muted border border-border rounded-xl px-3 py-2 text-xs font-mono font-bold text-foreground outline-none focus:border-primary">
                </div>

                <!-- Horario editable para programación institucional o excepcional -->
                <div class="col-span-2 rounded-xl border border-blue-100 bg-blue-50/50 p-2.5">
                  <div class="flex items-center justify-between gap-2 mb-2">
                    <label class="block font-bold text-muted-foreground">Hora del examen *</label>
                    <span class="text-[10px] text-blue-700 font-semibold">Editable para casos excepcionales</span>
                  </div>
                  <div class="grid grid-cols-2 gap-2">
                    <label class="block">
                      <span class="block text-[10px] font-bold text-muted-foreground mb-1">Hora de inicio</span>
                      <input
                        type="time"
                        [ngModel]="formHoraInicio"
                        (ngModelChange)="onHoraInicioChange($event)"
                        aria-label="Hora de inicio del examen"
                        class="w-full bg-white border border-border rounded-xl px-3 py-2 text-xs font-mono font-bold text-foreground outline-none focus:border-primary">
                    </label>
                    <label class="block">
                      <span class="block text-[10px] font-bold text-muted-foreground mb-1">Hora de conclusión</span>
                      <input
                        type="time"
                        [(ngModel)]="formHoraFin"
                        [readonly]="modoSoloSegundaInstancia()"
                        [class.opacity-75]="modoSoloSegundaInstancia()"
                        aria-label="Hora de conclusión del examen"
                        class="w-full bg-white border border-border rounded-xl px-3 py-2 text-xs font-mono font-bold text-foreground outline-none focus:border-primary">
                    </label>
                  </div>
                  <p class="mt-1.5 text-[10px] text-muted-foreground">
                    {{ modoSoloSegundaInstancia()
                      ? 'En 2da Instancia la hora de conclusión se calcula automáticamente 90 minutos después de la hora de inicio.'
                      : 'El horario habitual de SEA se carga como referencia y puedes modificarlo antes de guardar.' }}
                  </p>
                </div>

                <!-- Modalidad de Evaluación -->
                <div class="col-span-2">
                  <label class="block font-bold text-muted-foreground mb-1">Modalidad de Examen</label>
                  <select [(ngModel)]="formModalidad" [disabled]="modoSoloSegundaInstancia()" class="w-full bg-muted border border-border rounded-xl px-3 py-2 text-xs font-bold text-foreground outline-none focus:border-primary cursor-pointer disabled:opacity-75 disabled:cursor-not-allowed">
                    <option value="PRESENCIAL_CARTILLA">🟦 Con Cartilla</option>
                    <option value="PRESENCIAL_SIN_CARTILLA">🟩 Sin Cartilla</option>
                    <option value="VIRTUAL">🟪 Virtual</option>
                  </select>
                </div>

              </div>
            </div>

            <!-- Botones de Acción -->
            <div class="flex justify-end gap-2 pt-2 border-t border-border">
              <button (click)="cerrarModalFormulario()" class="px-4 py-2 rounded-xl border border-border text-xs font-bold text-muted-foreground cursor-pointer">Cancelar</button>
              <button (click)="guardarExamenModal()" [disabled]="cargando()" class="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-black cursor-pointer shadow-xs disabled:opacity-50 disabled:cursor-not-allowed">
                {{ cargando() ? 'Guardando...' : 'Guardar Examen en BD' }}
              </button>
            </div>

          </div>
        </div>
      }

      <!-- MODAL 4: REPROGRAMAR POR RANGO (SUSPENSIÓN) -->
      @if (dialogReprogramarRango()) {
        <div class="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-fade-in">
          <div class="bg-card border border-border rounded-2xl max-w-lg max-h-[calc(100vh-2rem)] overflow-y-auto w-full p-6 shadow-2xl space-y-4 animate-scale-in">
            
            <div class="flex items-start justify-between border-b border-border pb-3">
              <div class="flex items-center gap-2.5">
                <div class="h-9 w-9 rounded-xl bg-indigo-100 text-indigo-800 flex items-center justify-center">
                  <i class="pi pi-calendar-plus text-base"></i>
                </div>
                <div>
                  <h3 class="text-sm font-black text-foreground">Reprogramar por Rango (Suspensión)</h3>
                  <p class="text-xs text-muted-foreground">{{ sedeSeleccionada()?.name || 'Sede institucional' }} · Programación Oficial</p>
                </div>
              </div>

              <button (click)="cerrarModalReprogramarRango()" class="text-muted-foreground hover:text-foreground text-sm cursor-pointer">
                <i class="pi pi-times"></i>
              </button>
            </div>

            <div class="rounded-xl border border-indigo-200 bg-indigo-50/70 p-3 text-[11px] text-indigo-950 space-y-1">
              <div class="flex items-center gap-1.5 font-bold text-indigo-900">
                <i class="pi pi-info-circle"></i>
                <span>Traslado masivo de fechas por contingencia o suspensión:</span>
              </div>
              <p class="leading-relaxed">
                Selecciona la carrera y el rango de fechas que sufrió la suspensión. Los exámenes se reprogramarán correlativamente día a día (ej. 14 y 15 se trasladan al 28 y 29).
              </p>
            </div>

            <div class="space-y-3">
              <!-- Selección de Carrera -->
              <div>
                <label class="block text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground mb-1">
                  Carrera a reprogramar *
                </label>
                <select 
                  [ngModel]="rangoCarreraCodigo()"
                  (ngModelChange)="rangoCarreraCodigo.set($event)"
                  class="w-full bg-muted border border-border rounded-xl px-3 py-2 text-xs font-bold text-foreground outline-none focus:border-primary">
                  <option value="__TODAS_LAS_CARRERAS__">🌐 Todas las carreras de la sede (Reprogramación Institucional)</option>
                  @for (c of carreras(); track c.careerCode) {
                    <option [value]="c.careerCode">{{ c.careerName }} ({{ c.careerCode }})</option>
                  }
                </select>
              </div>

              <!-- Rango Origen -->
              <div class="grid grid-cols-2 gap-3">
                <div>
                  <label class="block text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground mb-1">
                    Fecha Origen Desde *
                  </label>
                  <input 
                    type="date" 
                    [ngModel]="rangoFechaDesdeOrigen()"
                    (ngModelChange)="rangoFechaDesdeOrigen.set($event)"
                    class="w-full bg-muted border border-border rounded-xl px-3 py-2 text-xs font-mono font-bold text-foreground outline-none focus:border-primary">
                </div>

                <div>
                  <label class="block text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground mb-1">
                    Fecha Origen Hasta *
                  </label>
                  <input 
                    type="date" 
                    [ngModel]="rangoFechaHastaOrigen()"
                    (ngModelChange)="rangoFechaHastaOrigen.set($event)"
                    class="w-full bg-muted border border-border rounded-xl px-3 py-2 text-xs font-mono font-bold text-foreground outline-none focus:border-primary">
                </div>
              </div>

              <!-- Nueva Fecha de Inicio -->
              <div>
                <label class="block text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground mb-1">
                  Nueva Fecha de Inicio * (Día al que se traslada la primera fecha)
                </label>
                <input 
                  type="date" 
                  [ngModel]="rangoFechaNuevaInicio()"
                  (ngModelChange)="rangoFechaNuevaInicio.set($event)"
                  class="w-full bg-muted border border-border rounded-xl px-3 py-2 text-xs font-mono font-bold text-foreground outline-none focus:border-primary">
              </div>

              <!-- Motivo -->
              <div>
                <label class="block text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground mb-1">
                  Motivo de la Reprogramación (Queda registrado en auditoría)
                </label>
                <input 
                  type="text" 
                  [ngModel]="rangoMotivo()"
                  (ngModelChange)="rangoMotivo.set($event)"
                  placeholder="Ej: Suspensión de actividades por paro cívico"
                  class="w-full bg-muted border border-border rounded-xl px-3 py-2 text-xs font-medium text-foreground outline-none focus:border-primary">
              </div>

              <!-- Vista Previa de Traslados -->
              @if (rangoFechaDesdeOrigen() && rangoFechaHastaOrigen()) {
                <div class="rounded-xl border border-border bg-muted/30 p-3 space-y-2 text-xs">
                  <div class="flex items-center justify-between">
                    <span class="text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground">Vista previa de exámenes afectados:</span>
                    <span class="rounded-full bg-indigo-100 text-indigo-800 px-2 py-0.5 text-[10px] font-black">
                      {{ examenesEnRangoReprogramar().length }} exámenes
                    </span>
                  </div>

                  @if (examenesEnRangoReprogramar().length === 0) {
                    <p class="text-[11px] text-muted-foreground italic">No hay exámenes activos en el rango de fechas indicado.</p>
                  } @else {
                    <div class="space-y-1 max-h-36 overflow-y-auto pr-1">
                      @for (item of desgloseReprogramacion(); track item.fechaOriginal) {
                        <div class="flex items-center justify-between p-2 rounded-lg bg-card border border-border text-[11px]">
                          <span class="font-mono text-rose-600 font-bold">{{ item.fechaOriginal }}</span>
                          <i class="pi pi-arrow-right text-[10px] text-muted-foreground"></i>
                          <span class="font-mono text-emerald-600 font-bold">{{ item.fechaDestino || 'Por definir' }}</span>
                          <span class="font-bold text-muted-foreground">({{ item.cantidad }} exam.)</span>
                        </div>
                      }
                    </div>
                  }
                </div>
              }
            </div>

            <div class="sticky bottom-0 flex justify-end gap-2 bg-card pt-3 border-t border-border">
              <button (click)="cerrarModalReprogramarRango()" class="px-4 py-2 rounded-xl border border-border text-xs font-bold text-muted-foreground cursor-pointer">
                Cancelar
              </button>
              <button 
                [disabled]="examenesEnRangoReprogramar().length === 0 || !rangoFechaNuevaInicio() || reprogramandoRango()"
                (click)="procesarReprogramarRango()"
                class="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer">
                @if (reprogramandoRango()) { <i class="pi pi-spin pi-spinner mr-1"></i> Procesando... } @else { Confirmar Reprogramación }
              </button>
            </div>

          </div>
        </div>
      }

      <!-- MODAL: Solicitar Modificación de Examen (Director de Carrera) -->
      @if (modalSolicitudAbierta() && examenParaSolicitud()) {
        <div class="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 animate-in fade-in duration-150">
          <div class="bg-card border border-border rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden animate-in zoom-in-95 duration-150">
            <div class="flex items-center justify-between border-b border-border px-6 py-4 bg-amber-50/50 dark:bg-amber-950/20">
              <div class="flex items-center gap-2.5 text-amber-800 dark:text-amber-300 font-black text-sm">
                <i class="pi pi-calendar-plus text-base"></i>
                <span>Solicitar Reprogramación a Vicerrectorado</span>
              </div>
              <button (click)="cerrarModalSolicitar()" class="text-muted-foreground hover:text-foreground cursor-pointer">
                <i class="pi pi-times"></i>
              </button>
            </div>

            <div class="p-6 space-y-4 text-xs">
              <!-- Contexto del Examen -->
              <div class="p-3.5 bg-muted/40 rounded-xl space-y-1.5 border border-border">
                <div class="font-bold text-foreground text-sm flex items-center justify-between">
                  <span>{{ examenParaSolicitud()?.materia }}</span>
                  <span class="text-xs text-muted-foreground font-mono">Grupo {{ examenParaSolicitud()?.grupo }}</span>
                </div>
                <div class="text-[11px] text-muted-foreground font-medium">
                  Docente: {{ examenParaSolicitud()?.docenteNombre }} · Carrera: {{ examenParaSolicitud()?.carreraNombre || examenParaSolicitud()?.careerCode }} · Sede: {{ examenParaSolicitud()?.sedeCode }}
                </div>
                <div class="pt-1.5 border-t border-border flex items-center justify-between text-[11px]">
                  <span class="text-muted-foreground">Horario y Estado:</span>
                  <div class="flex items-center gap-2">
                    <span class="font-mono font-bold text-foreground">{{ examenParaSolicitud()?.fecha }} ({{ examenParaSolicitud()?.horario }})</span>
                    <span class="px-2 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-wider"
                      [class]="examenParaSolicitud()?.estado === 'IMPRESO' ? 'bg-blue-100 dark:bg-blue-950 text-blue-800 dark:text-blue-300 border border-blue-200 dark:border-blue-800' : 'bg-muted text-muted-foreground border border-border'">
                      {{ examenParaSolicitud()?.estado }}
                    </span>
                  </div>
                </div>
                @if (examenParaSolicitud()?.estado === 'IMPRESO') {
                  <div class="mt-2 p-2.5 bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 rounded-lg flex items-center gap-2 text-[10px] text-blue-800 dark:text-blue-300">
                    <i class="pi pi-info-circle text-xs text-blue-600 shrink-0"></i>
                    <span>Este examen ya fue impreso. La aprobación en Vicerrectorado reprogramará la fecha oficial de rendición en el sistema.</span>
                  </div>
                }
              </div>

              <!-- Formulario de Propuesta -->
              <div class="space-y-3">
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label class="block font-bold text-foreground mb-1">Nueva Fecha Propuesta *</label>
                    <input 
                      type="date" 
                      [(ngModel)]="solicitudFechaPropuesta"
                      [min]="fechaMinimaSolicitud()"
                      class="w-full bg-background border border-border rounded-xl px-3 py-2 text-xs font-mono font-bold text-foreground focus:ring-2 focus:ring-amber-500 focus:outline-none">
                  </div>
                  <div>
                    <label class="block font-bold text-foreground mb-1">Nuevo Horario Propuesto *</label>
                    <input 
                      type="text" 
                      [(ngModel)]="solicitudHorarioPropuesto"
                      placeholder="Ej. 08:00 o 08:00 - 09:30"
                      class="w-full bg-background border border-border rounded-xl px-3 py-2 text-xs font-mono font-bold text-foreground focus:ring-2 focus:ring-amber-500 focus:outline-none">
                  </div>
                </div>

                <div>
                  <label class="block font-bold text-foreground mb-1">Nueva Modalidad Propuesta *</label>
                  <select 
                    [(ngModel)]="solicitudModalidadPropuesta"
                    class="w-full bg-background border border-border rounded-xl px-3 py-2 text-xs font-bold text-foreground focus:ring-2 focus:ring-amber-500 focus:outline-none cursor-pointer">
                    <option value="PRESENCIAL_CARTILLA">Presencial con Cartilla OMR</option>
                    <option value="PRESENCIAL_SIN_CARTILLA">Presencial sin Cartilla (Registro de notas)</option>
                    <option value="VIRTUAL">Virtual</option>
                  </select>
                </div>

                <div>
                  <label class="block font-bold text-foreground mb-1">
                    Motivo Académico de la Solicitud * (Obligatorio, mín. 10 caracteres)
                  </label>
                  <textarea 
                    [(ngModel)]="solicitudMotivo"
                    rows="3"
                    placeholder="Describe el motivo académico institucional (cruce de fechas, viaje institucional, etc.)..."
                    class="w-full bg-background border border-border rounded-xl p-3 text-xs text-foreground focus:ring-2 focus:ring-amber-500 focus:outline-none"></textarea>
                </div>
              </div>
            </div>

            <div class="flex items-center justify-end gap-2.5 border-t border-border px-6 py-4 bg-muted/20">
              <button (click)="cerrarModalSolicitar()" class="px-4 py-2 rounded-xl border border-border text-xs font-bold hover:bg-muted text-muted-foreground cursor-pointer">
                Cancelar
              </button>
              <button 
                (click)="enviarSolicitudModificacion()"
                [disabled]="enviandoSolicitud()"
                class="px-5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold cursor-pointer inline-flex items-center gap-1.5 shadow-xs disabled:opacity-50">
                @if (enviandoSolicitud()) {
                  <i class="pi pi-spin pi-spinner text-xs"></i>
                } @else {
                  <i class="pi pi-send text-xs"></i>
                }
                <span>Enviar a Vicerrectorado</span>
              </button>
            </div>
          </div>
        </div>
      }

      <!-- MODAL: Ver Detalle de Solicitud (En Revisión) -->
      @if (modalDetalleSolicitudAbierta() && solicitudSeleccionada()) {
        <div class="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 animate-in fade-in duration-150">
          <div class="bg-card border border-border rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden animate-in zoom-in-95 duration-150">
            <div class="flex items-center justify-between border-b border-border px-6 py-4 bg-muted/20">
              <div class="flex items-center gap-2 font-black text-sm text-foreground">
                <i class="pi pi-info-circle text-amber-600"></i>
                <span>Detalle de Solicitud de Reprogramación</span>
              </div>
              <button (click)="cerrarModalDetalle()" class="text-muted-foreground hover:text-foreground cursor-pointer">
                <i class="pi pi-times"></i>
              </button>
            </div>

            <div class="p-6 space-y-4 text-xs">
              <div class="p-3 bg-muted/30 rounded-xl space-y-1">
                <div class="font-bold text-foreground text-sm">{{ solicitudSeleccionada()?.materiaNombre }} ({{ solicitudSeleccionada()?.grupo }})</div>
                <div class="text-[11px] text-muted-foreground font-mono">{{ solicitudSeleccionada()?.carreraCodigo }} · Sede {{ solicitudSeleccionada()?.sedeCodigo }}</div>
                <div class="text-[10px] text-muted-foreground">Solicitado por: <strong>{{ solicitudSeleccionada()?.solicitanteNombre }}</strong> ({{ solicitudSeleccionada()?.solicitanteRol }})</div>
              </div>

              <div class="grid grid-cols-2 gap-3">
                <div class="p-3 bg-slate-50 dark:bg-slate-900 rounded-xl border border-border">
                  <div class="text-[10px] font-bold text-muted-foreground uppercase tracking-wider mb-1">Horario Original</div>
                  <div class="font-mono font-bold text-foreground">{{ solicitudSeleccionada()?.fechaOriginal }}</div>
                  <div class="text-[11px] text-muted-foreground">{{ solicitudSeleccionada()?.horarioOriginal }}</div>
                  <div class="text-[10px] text-muted-foreground">{{ solicitudSeleccionada()?.modalidadOriginal }}</div>
                </div>

                <div class="p-3 bg-emerald-50 dark:bg-emerald-950/30 rounded-xl border border-emerald-200 dark:border-emerald-800">
                  <div class="text-[10px] font-bold text-emerald-700 dark:text-emerald-300 uppercase tracking-wider mb-1">Horario Propuesto</div>
                  <div class="font-mono font-bold text-emerald-800 dark:text-emerald-200">{{ solicitudSeleccionada()?.fechaPropuesta }}</div>
                  <div class="text-[11px] text-emerald-700 dark:text-emerald-300 font-semibold">{{ solicitudSeleccionada()?.horarioPropuesto }}</div>
                  <div class="text-[10px] text-emerald-700 dark:text-emerald-400">{{ solicitudSeleccionada()?.modalidadPropuesta }}</div>
                </div>
              </div>

              <div>
                <label class="block font-bold text-foreground mb-1">Motivo Justificado:</label>
                <div class="p-3 bg-muted/20 border border-border rounded-xl text-foreground text-[11px] italic">
                  "{{ solicitudSeleccionada()?.motivo }}"
                </div>
              </div>

              <div class="flex items-center justify-between text-[10px] text-muted-foreground font-mono pt-2 border-t border-border">
                <span>Estado: <strong class="text-amber-600">{{ solicitudSeleccionada()?.estado }}</strong></span>
                <span>Enviado: {{ solicitudSeleccionada()?.creadoEn }}</span>
              </div>
            </div>

            <div class="flex items-center justify-end gap-2 border-t border-border px-6 py-3 bg-muted/10">
              <button (click)="cerrarModalDetalle()" class="px-4 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-bold cursor-pointer">
                Cerrar
              </button>
            </div>
          </div>
        </div>
      }

      <!-- MODAL: Bandeja de Solicitudes de Vicerrectorado -->
      @if (modalBandejaVicerrectorAbierta()) {
        <div class="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 animate-in fade-in duration-150">
          <div class="bg-card border border-border rounded-2xl shadow-2xl w-full max-w-4xl max-h-[85vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-150">
            <div class="flex items-center justify-between border-b border-border px-6 py-4 bg-muted/20">
              <div class="flex items-center gap-2.5 text-foreground font-black text-sm">
                <i class="pi pi-inbox text-amber-600 text-lg"></i>
                <span>Bandeja de Aprobación de Exámenes (Vicerrectorado)</span>
                <span class="rounded-full bg-amber-100 text-amber-800 border border-amber-300 px-2.5 py-0.5 text-[10px] font-black">
                  {{ solicitudesPendientesVicerrector().length }} Pendientes
                </span>
              </div>
              <button (click)="cerrarBandejaVicerrector()" class="text-muted-foreground hover:text-foreground cursor-pointer">
                <i class="pi pi-times"></i>
              </button>
            </div>

            <div class="p-6 overflow-y-auto space-y-4 text-xs flex-1">
              @if (solicitudesPendientesVicerrector().length === 0) {
                <div class="py-12 text-center text-muted-foreground">
                  <i class="pi pi-check-circle text-emerald-500 text-3xl mb-2 block"></i>
                  <p class="font-bold">No hay solicitudes pendientes en tus sedes asignadas.</p>
                </div>
              } @else {
                <div class="divide-y divide-border border border-border rounded-xl overflow-hidden">
                  @for (sol of solicitudesPendientesVicerrector(); track sol.id) {
                    <div class="p-4 hover:bg-muted/10 transition-colors space-y-3">
                      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div>
                          <span class="font-black text-sm text-foreground">{{ sol.materiaNombre }} ({{ sol.grupo }})</span>
                          <span class="text-xs text-muted-foreground ml-2 font-mono">{{ sol.carreraCodigo }} · Sede {{ sol.sedeCodigo }}</span>
                        </div>
                        <div class="text-[11px] text-muted-foreground">
                          Solicitó: <strong>{{ sol.solicitanteNombre }}</strong>
                        </div>
                      </div>

                      <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                        <div class="p-2.5 bg-muted/30 rounded-lg border border-border">
                          <span class="text-[10px] font-bold text-muted-foreground uppercase block mb-0.5">Horario Original:</span>
                          <div class="font-mono font-bold">{{ sol.fechaOriginal }} · {{ sol.horarioOriginal }}</div>
                          <div class="text-[10px] text-muted-foreground">{{ sol.modalidadOriginal }}</div>
                        </div>
                        <div class="p-2.5 bg-emerald-50 dark:bg-emerald-950/20 rounded-lg border border-emerald-200 dark:border-emerald-800">
                          <span class="text-[10px] font-bold text-emerald-700 dark:text-emerald-300 uppercase block mb-0.5">Nuevo Horario Propuesto:</span>
                          <div class="font-mono font-bold text-emerald-800 dark:text-emerald-200">{{ sol.fechaPropuesta }} · {{ sol.horarioPropuesto }}</div>
                          <div class="text-[10px] text-emerald-700 dark:text-emerald-400 font-medium">{{ sol.modalidadPropuesta }}</div>
                        </div>
                      </div>

                      <div class="text-[11px] text-muted-foreground italic bg-muted/20 p-2.5 rounded-lg border border-border">
                        "{{ sol.motivo }}"
                      </div>

                      <div class="flex items-center justify-end gap-2 pt-1">
                        <button 
                          (click)="aprobarSolicitudVicerrector(sol)"
                          [disabled]="procesandoResolucionId() === sol.id"
                          class="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs px-3.5 py-1.5 rounded-xl transition-colors cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-50">
                          @if (procesandoResolucionId() === sol.id) {
                            <i class="pi pi-spin pi-spinner text-xs"></i>
                          } @else {
                            <i class="pi pi-check text-xs"></i>
                          }
                          <span>Aprobar Reprogramación</span>
                        </button>
                        <button 
                          (click)="abrirModalRechazoVicerrector(sol)"
                          [disabled]="procesandoResolucionId() === sol.id"
                          class="bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold text-xs px-3.5 py-1.5 rounded-xl transition-colors cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-50">
                          <i class="pi pi-times text-xs"></i>
                          <span>Rechazar</span>
                        </button>
                      </div>
                    </div>
                  }
                </div>
              }
            </div>

            <div class="flex items-center justify-end gap-2 border-t border-border px-6 py-3 bg-muted/10">
              <button (click)="cerrarBandejaVicerrector()" class="px-4 py-2 rounded-xl border border-border text-xs font-bold text-muted-foreground hover:bg-muted cursor-pointer">
                Cerrar Bandeja
              </button>
            </div>
          </div>
        </div>
      }

      <!-- MODAL: Rechazar Solicitud Vicerrectorado con Observación -->
      @if (modalRechazoVicerrectorAbierta() && solicitudParaRechazarVicerrector()) {
        <div class="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 animate-in fade-in duration-150">
          <div class="bg-card border border-border rounded-2xl shadow-2xl w-full max-w-md overflow-hidden animate-in zoom-in-95 duration-150">
            <div class="flex items-center justify-between border-b border-border px-5 py-4 bg-muted/20">
              <div class="flex items-center gap-2 text-rose-600 font-black text-sm">
                <i class="pi pi-exclamation-triangle"></i>
                <span>Rechazar Solicitud de Reprogramación</span>
              </div>
              <button (click)="cerrarModalRechazoVicerrector()" class="text-muted-foreground hover:text-foreground cursor-pointer">
                <i class="pi pi-times"></i>
              </button>
            </div>
            <div class="p-5 space-y-4 text-xs">
              <div class="p-3 bg-muted/30 rounded-xl space-y-1">
                <div class="font-bold text-foreground">{{ solicitudParaRechazarVicerrector()?.materiaNombre }} ({{ solicitudParaRechazarVicerrector()?.grupo }})</div>
                <div class="text-[10px] text-muted-foreground font-mono">Solicitante: {{ solicitudParaRechazarVicerrector()?.solicitanteNombre }}</div>
                <div class="text-[11px] text-muted-foreground italic">"{{ solicitudParaRechazarVicerrector()?.motivo }}"</div>
              </div>
              <div>
                <label class="block font-bold text-foreground mb-1">Observación o motivo de rechazo (opcional):</label>
                <textarea 
                  [(ngModel)]="observacionRechazoVicerrector" 
                  rows="3" 
                  class="w-full bg-background border border-border rounded-xl p-2.5 text-xs text-foreground focus:ring-2 focus:ring-rose-500 focus:outline-none"
                  placeholder="Explica al director por qué se rechaza la solicitud..."></textarea>
              </div>
            </div>
            <div class="flex items-center justify-end gap-2 border-t border-border px-5 py-3 bg-muted/10">
              <button (click)="cerrarModalRechazoVicerrector()" class="px-3 py-1.5 rounded-xl border border-border text-xs font-bold hover:bg-muted text-muted-foreground cursor-pointer">
                Cancelar
              </button>
              <button 
                (click)="confirmarRechazoVicerrector()" 
                [disabled]="procesandoResolucionId() !== null"
                class="px-4 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-50">
                @if (procesandoResolucionId() !== null) {
                  <i class="pi pi-spin pi-spinner text-xs"></i>
                }
                <span>Confirmar Rechazo</span>
              </button>
            </div>
          </div>
        </div>
      }

      <!-- MODAL: DETALLE DE ESTUDIANTES REZAGADOS / REPROGRAMADOS -->
      @if (dialogDetalleRezagados()) {
        <div class="fixed inset-0 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-fade-in">
          <div class="bg-card border border-amber-300 rounded-2xl max-w-4xl w-full max-h-[88vh] shadow-2xl overflow-hidden flex flex-col">
            <div class="p-5 border-b border-border bg-amber-500/5 flex items-start justify-between gap-4 shrink-0">
              <div class="flex items-center gap-3">
                <div class="h-10 w-10 rounded-xl bg-amber-100 text-amber-800 border border-amber-300 flex items-center justify-center">
                  <i class="pi pi-users text-lg"></i>
                </div>
                <div>
                  <h3 class="text-sm font-black text-foreground">Estudiantes con Examen Reprogramado</h3>
                  <p class="text-xs text-muted-foreground">
                    {{ examenSeleccionadoRezagados()?.codigo }} · {{ examenSeleccionadoRezagados()?.materia }} · Grupo {{ examenSeleccionadoRezagados()?.grupo }}
                  </p>
                </div>
              </div>
              <button (click)="cerrarModalDetalleRezagados()" class="text-muted-foreground hover:text-foreground cursor-pointer">
                <i class="pi pi-times"></i>
              </button>
            </div>
            <div class="p-5 overflow-y-auto">
              @if (cargandoDetalleRezagados()) {
                <div class="py-10 text-center text-xs font-bold text-muted-foreground">
                  <i class="pi pi-spinner pi-spin text-amber-600 mr-2"></i>Consultando estudiantes reprogramados...
                </div>
              } @else if (estudiantesRezagadosDetalle().length === 0) {
                <div class="rounded-xl border border-dashed border-border bg-muted/30 p-6 text-center text-xs text-muted-foreground">
                  No se encontraron estudiantes reprogramados registrados en este examen.
                </div>
              } @else {
                <div class="rounded-xl border border-border overflow-hidden">
                  <div class="overflow-x-auto">
                    <table class="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr class="bg-muted/50 border-b border-border text-[10px] font-black uppercase tracking-wide text-muted-foreground">
                          <th class="p-2.5">Código</th>
                          <th class="p-2.5">Estudiante</th>
                          <th class="p-2.5 text-center">Modalidad</th>
                          <th class="p-2.5 text-center">Variante</th>
                          <th class="p-2.5">Fecha / Usuario</th>
                          <th class="p-2.5 text-right">Nota /100</th>
                          <th class="p-2.5 text-center">Estado / SEA</th>
                        </tr>
                      </thead>
                      <tbody class="divide-y divide-border">
                        @for (est of estudiantesRezagadosDetalle(); track est.codigoEstudiante) {
                          <tr class="hover:bg-muted/20">
                            <td class="p-2.5 font-mono font-bold text-primary">{{ est.codigoEstudiante }}</td>
                            <td class="p-2.5 font-bold text-foreground">{{ est.nombreCompleto }}</td>
                            <td class="p-2.5 text-center">
                              @if (est.origen === 'ESCRITO_REZAGADO') {
                                <span class="px-2 py-0.5 rounded-full text-[9px] font-black bg-amber-100 text-amber-900 border border-amber-300">Escrito OMR</span>
                              } @else if (est.origen === 'AGENDADO_DIRECCION') {
                                <span class="px-2 py-0.5 rounded-full text-[9px] font-black bg-sky-100 text-sky-900 border border-sky-300">Agendado Dir.</span>
                              } @else {
                                <span class="px-2 py-0.5 rounded-full text-[9px] font-black bg-blue-100 text-blue-900 border border-blue-300">Oral Reprog.</span>
                              }
                            </td>
                            <td class="p-2.5 text-center">
                              @if (est.letraVariante) {
                                <span class="px-2 py-0.5 rounded bg-purple-100 text-purple-800 font-mono font-black text-[10px]">Tipo {{ est.letraVariante }}</span>
                              } @else {
                                <span class="text-muted-foreground">—</span>
                              }
                            </td>
                            <td class="p-2.5 text-[11px] text-muted-foreground">
                              <div>{{ est.fechaProgramada ? (est.fechaProgramada + (est.horarioProgramado ? ' · ' + est.horarioProgramado : '')) : (est.fechaExamenReprogramado || (est.fechaGeneracionRezagado ? est.fechaGeneracionRezagado.substring(0, 16).replace('T', ' ') : '—')) }}</div>
                              @if (est.generadoPor) {
                                <div class="text-[10px] font-mono">Por: {{ est.generadoPor }}</div>
                              }
                            </td>
                            <td class="p-2.5 text-right font-mono font-black text-foreground">
                              {{ est.notaSobre100 !== null && est.notaSobre100 !== undefined ? est.notaSobre100 : '—' }}
                            </td>
                            <td class="p-2.5 text-center">
                              <div class="flex flex-col items-center gap-0.5">
                                <span class="px-2 py-0.5 rounded text-[9px] font-black"
                                      [class.bg-emerald-100]="est.estadoCalificacion === 'APROBADO'"
                                      [class.text-emerald-800]="est.estadoCalificacion === 'APROBADO'"
                                      [class.bg-sky-100]="est.estadoCalificacion === 'AGENDADO'"
                                      [class.text-sky-800]="est.estadoCalificacion === 'AGENDADO'"
                                      [class.bg-amber-100]="est.estadoCalificacion === 'REPROBADO' || est.estadoCalificacion === 'PENDIENTE'"
                                      [class.text-amber-800]="est.estadoCalificacion === 'REPROBADO' || est.estadoCalificacion === 'PENDIENTE'"
                                      [class.bg-rose-100]="est.estadoCalificacion === 'ANULADO'"
                                      [class.text-rose-800]="est.estadoCalificacion === 'ANULADO'">
                                  {{ est.estadoCalificacion || 'PENDIENTE' }}
                                </span>
                                @if (est.sincronizadoSea) {
                                  <span class="text-[9px] font-bold text-emerald-700"><i class="pi pi-check text-[8px]"></i> SEA</span>
                                }
                              </div>
                            </td>
                          </tr>
                        }
                      </tbody>
                    </table>
                  </div>
                </div>
              }
            </div>
            <div class="p-3 bg-muted/60 border-t border-border flex justify-end shrink-0">
              <button (click)="cerrarModalDetalleRezagados()" class="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold cursor-pointer">
                Cerrar
              </button>
            </div>
          </div>
        </div>
      }

      <!-- MODAL: AGENDAR EXAMEN REPROGRAMADO (DIRECTOR DE CARRERA) -->
      <app-agendar-reprogramacion-modal
        [visible]="dialogAgendarReprogramacion()"
        [rolExamenId]="examenParaAgendarReprogramacion()?.id || ''"
        [materiaCodigo]="examenParaAgendarReprogramacion()?.codigo || ''"
        [materiaNombre]="examenParaAgendarReprogramacion()?.materia || ''"
        [grupo]="examenParaAgendarReprogramacion()?.grupo || ''"
        [tipoParcial]="examenParaAgendarReprogramacion()?.tipo || ''"
        [fechaOriginal]="examenParaAgendarReprogramacion()?.fecha || ''"
        [puedeEditarAgenda]="esDirectorCarrera() || esAdministrador() || esResponsable()"
        [puedeEditarFechaHora]="esAdministrador()"
        (closed)="cerrarModalAgendarReprogramacion()"
        (changed)="alCambiarAgendaReprogramacion()" />

      <!-- Toast Notificación -->
      @if (toastMessage()) {
        <div class="app-toast fixed bottom-6 right-6 bg-foreground text-background px-5 py-3 rounded-xl shadow-xl flex items-center gap-3 z-[20000] animate-bounce" role="status" aria-live="polite">
          <i class="pi pi-check-circle text-emerald-400 text-lg"></i>
          <span class="text-xs font-bold">{{ toastMessage() }}</span>
        </div>
      }

    </div>
  `
})
export class RolExamenesComponent implements OnInit {
  private readonly _gateway = inject(UnitepcGatewayService);
  private readonly _rolService = inject(RolExamenService);
  private readonly _feedback = inject(UiFeedbackService);
  private readonly _auth = inject(AuthService);
  private readonly _configuracionService = inject(ConfiguracionEvaluacionesService);
  private readonly _route = inject(ActivatedRoute);
  private readonly _solicitudesService = inject(SolicitudModificacionService);
  public readonly storage = inject(EvaluacionesStorageService);
  public readonly horasCandado72 = signal<number>(72);

  // Solicitudes de Modificación de Examen (Director -> Vicerrector)
  public readonly solicitudesPendientesPorRol = signal<Map<string, SolicitudModificacionResponse>>(new Map());
  public readonly solicitudesPendientesVicerrector = signal<SolicitudModificacionResponse[]>([]);
  public readonly modalSolicitudAbierta = signal<boolean>(false);
  public readonly examenParaSolicitud = signal<RolExamenItem | null>(null);
  public readonly enviandoSolicitud = signal<boolean>(false);
  public readonly modalBandejaVicerrectorAbierta = signal<boolean>(false);
  public readonly modalDetalleSolicitudAbierta = signal<boolean>(false);
  public readonly solicitudSeleccionada = signal<SolicitudModificacionResponse | null>(null);
  public readonly modalRechazoVicerrectorAbierta = signal<boolean>(false);
  public readonly solicitudParaRechazarVicerrector = signal<SolicitudModificacionResponse | null>(null);
  public observacionRechazoVicerrector = '';
  public readonly procesandoResolucionId = signal<string | null>(null);

  public solicitudFechaPropuesta = '';
  public solicitudHorarioPropuesto = '';
  public solicitudModalidadPropuesta = 'PRESENCIAL_CARTILLA';
  public solicitudMotivo = '';

  // Estado del Modal de Reprogramación Masiva por Rango
  public readonly dialogReprogramarRango = signal<boolean>(false);
  public readonly rangoCarreraCodigo = signal<string>('__TODAS_LAS_CARRERAS__');
  public readonly rangoFechaDesdeOrigen = signal<string>('');
  public readonly rangoFechaHastaOrigen = signal<string>('');
  public readonly rangoFechaNuevaInicio = signal<string>('');
  public readonly rangoMotivo = signal<string>('Suspensión de actividades académicas');
  public readonly reprogramandoRango = signal<boolean>(false);

  public readonly examenesEnRangoReprogramar = computed(() => {
    const desde = this.rangoFechaDesdeOrigen();
    const hasta = this.rangoFechaHastaOrigen();
    const carreraCod = this.rangoCarreraCodigo();
    if (!desde || !hasta) return [];
    return this.examenes().filter(e => {
      const matchCarrera = !carreraCod || carreraCod === '__TODAS_LAS_CARRERAS__' || e.careerCode === carreraCod;
      return matchCarrera && e.fecha && e.fecha >= desde && e.fecha <= hasta &&
        e.estado !== 'CALIFICADO' && e.estado !== 'CONFIRMADO' && e.estado !== 'SUSPENDIDO';
    });
  });

  public readonly desgloseReprogramacion = computed(() => {
    const items = this.examenesEnRangoReprogramar();
    const desde = this.rangoFechaDesdeOrigen();
    const nuevaInicio = this.rangoFechaNuevaInicio();
    if (!desde || !nuevaInicio || items.length === 0) return [];

    const conteoPorFecha: Record<string, number> = {};
    items.forEach(it => {
      conteoPorFecha[it.fecha] = (conteoPorFecha[it.fecha] || 0) + 1;
    });

    const fDesde = new Date(desde + 'T00:00:00');
    const fNueva = new Date(nuevaInicio + 'T00:00:00');

    return Object.keys(conteoPorFecha).sort().map(fOriginal => {
      const fOrig = new Date(fOriginal + 'T00:00:00');
      const diffDias = Math.round((fOrig.getTime() - fDesde.getTime()) / (1000 * 3600 * 24));
      const fDestino = new Date(fNueva.getTime() + diffDias * (1000 * 3600 * 24));
      const destStr = fDestino.toISOString().split('T')[0];
      return {
        fechaOriginal: fOriginal,
        fechaDestino: destStr,
        cantidad: conteoPorFecha[fOriginal]
      };
    });
  });
  public readonly esVicerrector = computed(() => this._auth.usuario()?.rol === 'VICERRECTOR');
  public readonly puedeEditarRolesVicerrector = computed(() => {
    return this._auth.usuario()?.puedeEditarRolesExamen ?? false;
  });
  public readonly esAdministrador = computed(() => this._auth.usuario()?.rol === 'ADMINISTRADOR_SISTEMA');
  public readonly esResponsable = computed(() => this._auth.usuario()?.rol === 'RESPONSABLE_EVALUACIONES');
  public readonly puedeListarTodasLasCarreras = computed(() => this.esAdministrador() || this.esResponsable());
  public readonly carreraTodasCodigo = '__TODAS_LAS_CARRERAS__';
  public readonly todasCarrerasSeleccionadas = computed(() =>
    this.puedeListarTodasLasCarreras() && !this.carreraSeleccionada()
  );
  public readonly esDirectorCarrera = computed(() => this._auth.usuario()?.rol === 'DIRECTOR_CARRERA');
  public readonly permitirDirectorEdicionRoles = computed(() => {
    return this._configuracionService.configuracion().permitirDirectorEdicionRoles ?? true;
  });
  public readonly permitirDirectorSegundaInstancia = computed(() => {
    return this._configuracionService.configuracion().permitirDirectorSegundaInstancia ?? true;
  });

  public puedeVerBotonEditar(row?: RolExamenItem): boolean {
    if (this.esAdministrador() || this.esResponsable()) return true;
    if (this.esVicerrector()) {
      return this.puedeEditarRolesVicerrector();
    }
    if (this.esDirectorCarrera()) {
      return this.permitirDirectorEdicionRoles();
    }
    return false;
  }

  public readonly puedeVerBotonSubirInstancias = computed(() =>
    this.esAdministrador() || this.esResponsable()
  );

  public readonly puedeVerBotonProgramarSegundaInstancia = computed(() =>
    this.esAdministrador()
    || this.esResponsable()
    || (this.esDirectorCarrera() && this.permitirDirectorSegundaInstancia())
  );

  public readonly puedeVerBotonAnadirExamen = computed(() => {
    if (this.esAdministrador() || this.esResponsable()) return true;
    if (this.esVicerrector()) {
      return this.puedeEditarRolesVicerrector();
    }
    if (!this.esDirectorCarrera()) return false;
    if (!this.permitirDirectorEdicionRoles()) return false;

    // Si el director filtró por una fecha 'desde', esa fecha debe respetar el candado de 72h
    const fDesde = this.filtroFechaDesde();
    if (fDesde && this.estaFechaBloqueadaPorCandado(fDesde)) {
      return false;
    }
    // Si el director filtró por una fecha 'hasta' y no 'desde', y 'hasta' está bloqueada
    const fHasta = this.filtroFechaHasta();
    if (!fDesde && fHasta && this.estaFechaBloqueadaPorCandado(fHasta)) {
      return false;
    }
    return true;
  });

  // Estados de Datos Reales de SEA
  public sedes = signal<BranchOffice[]>([]);
  public sedeSeleccionada = signal<BranchOffice | null>(null);

  public carreras = signal<Career[]>([]);
  public carreraSeleccionada = signal<Career | null>(null);

  public materias = signal<Course[]>([]);
  public grupos = signal<GroupItem[]>([]);

  public materiaOpciones = computed<SearchableSelectOption[]>(() =>
    [...this.materias()]
      .sort((a, b) => a.courseCode.localeCompare(b.courseCode, 'es', { numeric: true, sensitivity: 'base' }))
      .map(materia => ({
        value: materia.syllabusCourseId,
        label: `${materia.courseCode} - ${materia.courseName} (Sem ${materia.semester}°)`,
        searchText: `${materia.courseCode} ${materia.courseName}`
      }))
  );

  // Estados de Carga
  public cargando = signal<boolean>(false);
  public cargandoCarreras = signal<boolean>(false);
  public cargandoRoles = signal<boolean>(false);
  public cargandoGrupoFormulario = signal<boolean>(false);

  // Filtros Reactivos con Signals
  public filtroSemestre = signal<string | number>('Todos');
  public filtroTipo = signal<string>('Todos');
  public filtroModalidad = signal<string>('Todos');
  public busquedaMateria = signal<string>('');
  public filtroFechaDesde = signal<string>('');
  public filtroFechaHasta = signal<string>('');
  public soloConRezagados = signal<boolean>(false);

  public totalExamenesConRezagados = computed(() =>
    this.examenes().filter(e => e.tieneRezagados === true).length
  );

  public dialogDetalleRezagados = signal<boolean>(false);
  public examenSeleccionadoRezagados = signal<RolExamenItem | null>(null);
  public estudiantesRezagadosDetalle = signal<EstudianteRezagadoDto[]>([]);
  public cargandoDetalleRezagados = signal<boolean>(false);
  public dialogAgendarReprogramacion = signal<boolean>(false);
  public examenParaAgendarReprogramacion = signal<RolExamenItem | null>(null);

  public toastMessage = signal<string | null>(null);

  // Modales
  public dialogSubirExcel = signal<boolean>(false);
  public excelCargadoNombre = signal<string | null>(null);
  public excelItemsImportados = signal<RolExamenItem[]>([]);
  public excelErroresImportacion = signal<string[]>([]);
  public excelAdvertenciasHorario = signal<AdvertenciaHorarioImportacion[]>([]);
  public excelAdvertenciasProgramacion = signal<AdvertenciaProgramacionImportacion[]>([]);

  public dialogSubirInstancias = signal<boolean>(false);
  public instanciasDragActivo = signal<boolean>(false);
  public instanciasCargadasNombre = signal<string | null>(null);
  public instanciasItemsImportados = signal<InstanciaImportacionItem[]>([]);
  public instanciasErroresImportacion = signal<string[]>([]);
  public instanciasAdvertenciasHorario = signal<AdvertenciaHorarioImportacion[]>([]);

  public dialogFormulario = signal<boolean>(false);
  public modoSoloSegundaInstancia = signal<boolean>(false);
  public itemEditando = signal<RolExamenItem | null>(null);

  // Formulario
  public formMateriaObj = signal<Course | null>(null);
  public formGrupoObj = signal<GroupItem | null>(null);

  public formTipo: '1er Parcial' | '2do Parcial' | 'Final' | '2da Instancia' = this._configuracionService.resolverParcialDisplayCorto();
  public formFecha = '';
  public formHoraInicio = '08:15';
  public formHoraFin = '09:45';
  public formModalidad: 'PRESENCIAL_CARTILLA' | 'PRESENCIAL_SIN_CARTILLA' | 'VIRTUAL' = 'PRESENCIAL_CARTILLA';

  // Lista de Exámenes del Rol (Cargada desde la BD persistente)
  public examenes = signal<RolExamenItem[]>([]);

  // Grupos disponibles de la materia actualmente seleccionada en el formulario
  public gruposDeMateria = computed(() => {
    const mat = this.formMateriaObj();
    if (!mat) return [];
    return this.grupos().filter(g => g.syllabusCourseId === mat.syllabusCourseId);
  });

  // Semestres únicos disponibles de las materias de la carrera seleccionada
  public semestresDisponibles = computed(() => {
    const sems = new Set<number>();
    for (const m of this.materias()) {
      if (m.semester) sems.add(m.semester);
    }
    return Array.from(sems).sort((a, b) => a - b);
  });

  private _normalizar(texto: string): string {
    if (!texto) return '';
    return texto
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim();
  }

  // Computed: Filtro Reactivo Instantáneo con Signals
  public examenesFiltrados = computed(() => {
    let list = this.examenes();
    const query = this._normalizar(this.busquedaMateria());
    const sem = this.filtroSemestre();
    const tipo = this.filtroTipo();
    const modalidad = this.filtroModalidad();
    const desde = this.filtroFechaDesde();
    const hasta = this.filtroFechaHasta();

    if (sem !== 'Todos') {
      list = list.filter(e => e.semestre === Number(sem));
    }

    if (tipo !== 'Todos') {
      list = list.filter(e => e.tipo === tipo);
    }

    if (modalidad !== 'Todos') {
      list = list.filter(e => {
        const modItem = e.modalidad || (e.conCartilla ? 'PRESENCIAL_CARTILLA' : 'PRESENCIAL_SIN_CARTILLA');
        return modItem === modalidad;
      });
    }

    if (desde) {
      list = list.filter(e => e.fecha && e.fecha >= desde);
    }
    if (hasta) {
      list = list.filter(e => e.fecha && e.fecha <= hasta);
    }
    if (this.soloConRezagados()) {
      list = list.filter(e => e.tieneRezagados === true);
    }

    if (query) {
      list = list.filter(e => 
        this._normalizar(e.materia).includes(query) ||
        this._normalizar(e.codigo).includes(query) ||
        this._normalizar(e.docenteNombre).includes(query) ||
        this._normalizar(e.docenteCI).includes(query) ||
        this._normalizar(e.aula).includes(query) ||
        this._normalizar(e.grupo).includes(query)
      );
    }

    return [...list].sort((a, b) => {
      const codigo = a.codigo.localeCompare(b.codigo, 'es', { numeric: true, sensitivity: 'base' });
      if (codigo !== 0) return codigo;
      const grupo = a.grupo.localeCompare(b.grupo, 'es', { numeric: true, sensitivity: 'base' });
      if (grupo !== 0) return grupo;
      const tipoOrden: Record<string, number> = { '1er Parcial': 1, '2do Parcial': 2, 'Final': 3, '2da Instancia': 4 };
      const tipo = (tipoOrden[a.tipo] || 99) - (tipoOrden[b.tipo] || 99);
      if (tipo !== 0) return tipo;
      return (a.version || 1) - (b.version || 1);
    });
  });

  public ngOnInit(): void {
    this._cargarSedes();
    this.cargarSolicitudesModificacion();
    this._configuracionService.cargar().subscribe({
      next: config => {
        this.horasCandado72.set(config.horasCandado72 ?? 72);
        if (config?.examenEnCurso) {
          const parcialDefecto = this._configuracionService.resolverParcialDisplayCorto(config.examenEnCurso);
          this.formTipo = parcialDefecto;
        }
      }
    });
    this._route.queryParams.subscribe(params => {
      const busqueda = params['busqueda'];
      if (busqueda && typeof busqueda === 'string') {
        this.busquedaMateria.set(busqueda);
      }
    });
  }

  public onSedeChange(sedeCode: string): void {
    const sede = this.sedes().find(s => s.code === sedeCode);
    if (sede) {
      this.sedeSeleccionada.set(sede);
      this._cargarCarreras(sede.code);
    }
  }

  public onCarreraChange(careerCode: string): void {
    if (this.puedeListarTodasLasCarreras() && careerCode === this.carreraTodasCodigo) {
      this.carreraSeleccionada.set(null);
      this.materias.set([]);
      this.grupos.set([]);
      this.cargando.set(false);
      this._cargarRolesOficiales();
      return;
    }

    const carrera = this.carreras().find(c => c.careerCode === careerCode);
    if (carrera) {
      this.carreraSeleccionada.set(carrera);
      this._cargarMateriasYGrupos();
    }
  }

  public onMateriaFormChange(syllabusCourseId: string): void {
    const mat = this.materias().find(m => m.syllabusCourseId === syllabusCourseId);
    if (mat) {
      this.cargandoGrupoFormulario.set(false);
      this.formMateriaObj.set(mat);
      const grps = this.grupos().filter(g => g.syllabusCourseId === mat.syllabusCourseId);
      if (grps.length > 0) {
        this.formGrupoObj.set(grps[0]);
      } else {
        this.formGrupoObj.set(null);
        this._cargarGrupoParaFormulario(mat);
      }
    }
  }

  public seleccionarGrupoSEA(grp: GroupItem): void {
    this.formGrupoObj.set(grp);
    this._establecerHorarioFormulario(grp);
  }

  /**
   * Resuelve el grupo oficial del examen sin mezclar grupos de otras materias.
   * El identificador persistido es la referencia principal; los demás datos
   * solo se usan como respaldo para roles antiguos que no lo tengan.
   */
  private _resolverGrupoFormulario(mat: Course | null, item?: RolExamenItem): GroupItem | null {
    if (!mat) return null;

    const gruposMateria = this.grupos().filter(g => g.syllabusCourseId === mat.syllabusCourseId);
    if (gruposMateria.length === 0) return null;
    if (!item) return gruposMateria[0];

    const porId = gruposMateria.find(g => g.groupId === item.seaGroupId);
    if (porId) return porId;

    const codigo = this._normalizar(item.grupo);
    const tipoClase = this._normalizar(item.tipoClase);
    const porCodigoYTipo = gruposMateria.find(g =>
      this._normalizar(g.code) === codigo &&
      (!tipoClase || this._normalizar(g.classType) === tipoClase)
    );
    if (porCodigoYTipo) return porCodigoYTipo;

    // Solo usar el código sin tipo cuando no hay ambigüedad dentro de la materia.
    const porCodigo = gruposMateria.filter(g => this._normalizar(g.code) === codigo);
    return porCodigo.length === 1 ? porCodigo[0] : null;
  }

  /**
   * Recupera el grupo puntual desde SEA cuando la carga global aún no terminó.
   * Se fusiona únicamente la materia consultada para no perder otros grupos.
   */
  private _cargarGrupoParaFormulario(mat: Course, item?: RolExamenItem): void {
    const sede = this.sedeSeleccionada();
    const carrera = this.carreraSeleccionada();
    if (!sede || !carrera) return;

    const syllabusCourseId = mat.syllabusCourseId;
    this.cargandoGrupoFormulario.set(true);
    this._gateway.getGroups(
      '2-2026',
      sede.branchOfficeId,
      carrera.careerId,
      syllabusCourseId,
      sede.code,
      carrera.careerCode
    ).subscribe({
      next: grupos => {
        this.grupos.update(actuales => [
          ...actuales.filter(grupo => grupo.syllabusCourseId !== syllabusCourseId),
          ...grupos
        ]);

        // Evita que una respuesta tardía reemplace la selección de otra materia.
        if (this.formMateriaObj()?.syllabusCourseId === syllabusCourseId) {
          this.formGrupoObj.set(this._resolverGrupoFormulario(mat, item));
        }
        this.cargandoGrupoFormulario.set(false);
      },
      error: () => {
        this.cargandoGrupoFormulario.set(false);
      }
    });
  }

  public getHorarioSEAString(): string {
    const grp = this.formGrupoObj();
    if (grp && grp.schedules && grp.schedules.length > 0) {
      const sch = grp.schedules[0];
      return `${sch.startTime} - ${sch.endTime} (${this._obtenerNombreDia(sch.day)})`;
    }
    return '08:15 - 09:45';
  }

  public getAulaSEAString(): string {
    const grp = this.formGrupoObj();
    if (grp && grp.schedules && grp.schedules.length > 0) {
      const sch = grp.schedules[0];
      return `${sch.classroom || 'Aula'} · ${sch.campus || 'Campus'}`;
    }
    return 'Aula Central';
  }

  public limpiarRangoFechas(): void {
    this.filtroFechaDesde.set('');
    this.filtroFechaHasta.set('');
  }

  public limpiarTodosFiltros(): void {
    this.busquedaMateria.set('');
    this.filtroSemestre.set('Todos');
    this.filtroTipo.set('Todos');
    this.filtroModalidad.set('Todos');
    this.filtroFechaDesde.set('');
    this.filtroFechaHasta.set('');
  }

  public async vaciarRol(): Promise<void> {
    if (!this.esAdministrador()) {
      this._mostrarToast('Solo el administrador del sistema puede vaciar el rol de examen.');
      return;
    }
    const programados = this.examenes().filter(item => item.estado === 'PROGRAMADO');
    const protegidos = this.examenes().length - programados.length;
    if (programados.length === 0) {
      this._mostrarToast('No existen exámenes PROGRAMADOS que puedan eliminarse.');
      return;
    }
    if (!await this._feedback.confirmar(
      `Se eliminarán ${programados.length} exámenes PROGRAMADOS del servidor. ¿Deseas continuar?`,
      'Vaciar rol de examen',
      'warning',
      'Eliminar'
    )) {
      return;
    }

    this.cargando.set(true);
    this._rolService.vaciar(programados.map(item => item.id)).subscribe({
      next: () => {
        this.cargando.set(false);
        this._cargarRolesOficiales();
        const detalle = protegidos > 0 ? ` ${protegidos} exámenes avanzados se conservaron.` : '';
        this._mostrarToast(`Se eliminaron ${programados.length} exámenes del servidor.${detalle}`);
      },
      error: err => {
        this.cargando.set(false);
        this._mostrarToast(this._mensajeError(err, 'No se pudo vaciar el rol de examen oficial.'));
        this._cargarRolesOficiales();
      }
    });
  }

  private _cargarSedes(): void {
    this.cargando.set(true);
    this._gateway.getBranchOffices().subscribe({
      next: sedes => {
        this.sedes.set(sedes);
        const sedeInicial = this._gateway.resolverSedeInicial(sedes);
        if (sedeInicial) {
          this.sedeSeleccionada.set(sedeInicial);
          this._cargarCarreras(sedeInicial.code);
        }
      },
      error: () => this.cargando.set(false)
    });
  }

  private _cargarCarreras(branchCode: string): void {
    this.cargandoCarreras.set(true);
    this._gateway.getCareers(branchCode).subscribe({
      next: carreras => {
        this.carreras.set(carreras);
        this.cargandoCarreras.set(false);
        if (this.puedeListarTodasLasCarreras()) {
          this.carreraSeleccionada.set(null);
          this.materias.set([]);
          this.grupos.set([]);
          this.cargando.set(false);
          this._cargarRolesOficiales();
        } else if (carreras.length > 0) {
          this.carreraSeleccionada.set(carreras[0]);
          this._cargarMateriasYGrupos();
        } else {
          this.carreraSeleccionada.set(null);
          this.examenes.set([]);
          this.cargando.set(false);
        }
      },
      error: () => {
        this.cargandoCarreras.set(false);
        this.cargando.set(false);
      }
    });
  }

  private _cargarMateriasYGrupos(): void {
    const sede = this.sedeSeleccionada();
    const carrera = this.carreraSeleccionada();
    if (!sede || !carrera) return;

    this.cargando.set(true);

    this._cargarRolesOficiales();

    this._gateway.getCourses(sede.code, carrera.careerId).subscribe({
      next: materias => {
        this.materias.set([...materias].sort((a, b) =>
          a.courseCode.localeCompare(b.courseCode, 'es', { numeric: true, sensitivity: 'base' })
        ));

        this._gateway.getGroups('2-2026', sede.branchOfficeId, carrera.careerId, undefined, sede.code, carrera.careerCode).subscribe({
          next: grupos => {
            this.grupos.set(grupos);
            this.cargando.set(false);
          },
          error: () => {
            // No se usa un listado global de respaldo: podría mostrar grupos
            // fuera del alcance del director autenticado.
            this.grupos.set([]);
            this.cargando.set(false);
          }
        });
      },
      error: () => this.cargando.set(false)
    });
  }

  private _cargarRolesOficiales(): void {
    const sede = this.sedeSeleccionada();
    const carrera = this.carreraSeleccionada();
    if (!sede || (!carrera && !this.todasCarrerasSeleccionadas())) return;

    this.cargandoRoles.set(true);
    this._rolService.listar(sede.code, carrera?.careerCode).subscribe({
      next: roles => {
        this.examenes.set(roles.map(rol => this._mapearRolResponse(rol)));
        this.cargandoRoles.set(false);
      },
      error: err => {
        this.examenes.set([]);
        this.cargandoRoles.set(false);
        this._mostrarToast(this._mensajeError(err, 'No se pudo cargar el rol de exámenes desde el servidor.'));
      }
    });
  }

  private _obtenerNombreDia(codigoDia: string): string {
    switch (codigoDia?.toUpperCase()) {
      case 'LU': return 'Lunes';
      case 'MA': return 'Martes';
      case 'MI': return 'Miércoles';
      case 'JU': return 'Jueves';
      case 'VI': return 'Viernes';
      case 'SA': return 'Sábado';
      default: return 'Lunes';
    }
  }

  public getEstadoBadgeClass(estado: string): string {
    switch (estado) {
      case 'PROGRAMADO': return 'bg-blue-600 text-white';
      case 'PENDIENTE_FECHA': return 'bg-amber-600 text-white';
      case 'GENERADO': return 'bg-purple-700 text-white';
      case 'IMPRESO': return 'bg-indigo-600 text-white';
      case 'ENTREGADO': return 'bg-cyan-700 text-white';
      case 'DEVUELTO': return 'bg-amber-600 text-white';
      case 'PENDIENTE_NOTAS': return 'bg-amber-600 text-white';
      case 'CALIFICADO': return 'bg-emerald-600 text-white';
      case 'CONFIRMADO': return 'bg-teal-700 text-white';
      case 'SUSPENDIDO': return 'bg-rose-600 text-white';
      default: return 'bg-slate-600 text-white';
    }
  }

  public getEstadoLabel(row: RolExamenItem): string {
    if (row.estado === 'PENDIENTE_NOTAS' && row.modalidad === 'PRESENCIAL_CARTILLA') {
      return 'PENDIENTE DE CALIFICACIÓN';
    }
    return row.estado;
  }

  public getAdvertenciaHorarioFila(item: RolExamenItem): SeveridadAdvertenciaHorario | null {
    const grupo = this.grupos().find(actual => actual.groupId === item.seaGroupId)
      || this.grupos().find(actual => actual.code === item.grupo && actual.syllabusCourseId === item.seaSyllabusCourseId);
    if (!grupo) return 'ROJA';

    const horarios = (grupo.schedules || []).filter(Boolean);
    if (horarios.length === 0) return 'ROJA';

    const diaExamen = this._diaSemanaDeFecha(item.fecha);
    const horariosDelDia = horarios.filter(horario => this._diaSemanaCodigo(horario.day) === diaExamen);
    const horaExamen = this._horaAMinutos(item.horario);
    const coincideHorario = horaExamen !== null && horariosDelDia.some(horario => {
      const inicio = this._horaAMinutos(horario.startTime);
      const fin = this._horaAMinutos(horario.endTime);
      return inicio !== null && fin !== null && horaExamen >= inicio && horaExamen < fin;
    });
    if (horariosDelDia.length === 0 || !coincideHorario) return 'ROJA';

    const clase = this._normalizar(grupo.classType || '');
    const codigoGrupo = this._normalizar(grupo.code || '');
    const esClaseTeoricaTa = clase === 'ta' || codigoGrupo === 'ta' || codigoGrupo.startsWith('ta-');
    return esClaseTeoricaTa ? null : 'AMARILLA';
  }

  public getDetalleHorarioFila(item: RolExamenItem): string {
    const advertencia = this.getAdvertenciaHorarioFila(item);
    if (advertencia === 'AMARILLA') return 'Advertencia amarilla: el grupo no corresponde a una clase teórica TA.';
    if (advertencia === 'ROJA') return 'Advertencia roja: la fecha u hora no coincide con el horario oficial del grupo.';
    return 'Fecha y hora coinciden con el horario oficial del grupo TA.';
  }

  // Modales
  public abrirModalSubirExcel(): void {
    if (!this.esAdministrador()) {
      this._mostrarToast('Solo el administrador del sistema puede importar roles de examen desde Excel.');
      return;
    }
    this.excelCargadoNombre.set(null);
    this.excelItemsImportados.set([]);
    this.excelErroresImportacion.set([]);
    this.excelAdvertenciasHorario.set([]);
    this.excelAdvertenciasProgramacion.set([]);
    this.dialogSubirExcel.set(true);
  }

  public cerrarModalSubirExcel(): void {
    this.dialogSubirExcel.set(false);
  }

  public abrirModalSubirInstancias(): void {
    if (!this.puedeVerBotonSubirInstancias()) {
      this._mostrarToast('No tienes permiso para subir roles de segunda instancia.');
      return;
    }
    this.instanciasCargadasNombre.set(null);
    this.instanciasItemsImportados.set([]);
    this.instanciasErroresImportacion.set([]);
    this.instanciasAdvertenciasHorario.set([]);
    this.dialogSubirInstancias.set(true);
  }

  public cerrarModalSubirInstancias(): void {
    this.dialogSubirInstancias.set(false);
  }

  public descargarPlantillaInstancias(): void {
    const hojaInstancias = XLSX.utils.aoa_to_sheet([
      ['CÓDIGO MATERIA', 'GRUPO', 'SEMANA', 'FECHA', 'HORA INICIO', 'HORA FIN'],
      ['SIS-111', 'TA-01', 1, '17/12/2026', '08:15', '09:45']
    ]);
    hojaInstancias['!cols'] = [
      { wch: 20 }, { wch: 14 }, { wch: 12 }, { wch: 16 }, { wch: 16 }, { wch: 14 }
    ];

    const hojaInstrucciones = XLSX.utils.aoa_to_sheet([
      ['PLANTILLA PARA REGISTRAR 2DA INSTANCIA'],
      ['CÓDIGO MATERIA', 'Código oficial de la asignatura en la carrera seleccionada.'],
      ['GRUPO', 'Código oficial del grupo, por ejemplo TA-01.'],
      ['SEMANA', 'Número de semana académica; si no aplica, colocar 1.'],
      ['FECHA', 'Fecha de la segunda instancia en formato dd/mm/aaaa.'],
      ['HORA INICIO', 'Hora de inicio en formato HH:MM.'],
      ['HORA FIN', 'Hora de finalización en formato HH:MM.'],
      ['NOTA', 'La sede y la carrera se toman de la selección actual del módulo.'],
      ['NOTA', 'Las advertencias amarillas y rojas no impiden la carga, pero deben revisarse.']
    ]);
    hojaInstrucciones['!cols'] = [{ wch: 24 }, { wch: 95 }];

    const libro = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(libro, hojaInstancias, '2DA_INSTANCIA');
    XLSX.utils.book_append_sheet(libro, hojaInstrucciones, 'INSTRUCCIONES');
    XLSX.writeFile(libro, 'PLANTILLA_2DA_INSTANCIA.xlsx');
    this._mostrarToast('Se descargó la plantilla de 2da Instancia.');
  }

  public onInstanciasDragOver(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.instanciasDragActivo.set(true);
  }

  public onInstanciasDragLeave(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.instanciasDragActivo.set(false);
  }

  public onInstanciasDrop(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.instanciasDragActivo.set(false);
    const file = event.dataTransfer?.files?.[0];
    if (!file) return;
    const nombre = file.name.toLowerCase();
    if (!nombre.endsWith('.xlsx') && !nombre.endsWith('.xls')) {
      this._mostrarToast('Solo se permiten archivos Excel (.xlsx o .xls).');
      return;
    }
    this._procesarArchivoInstancias(file);
  }

  public onArchivoInstanciasSeleccionado(event: any): void {
    const file = event.target.files?.[0];
    if (!file) return;
    this._procesarArchivoInstancias(file);
    event.target.value = '';
  }

  private _procesarArchivoInstancias(file: File): void {

    this.instanciasCargadasNombre.set(file.name);
    this.instanciasItemsImportados.set([]);
    this.instanciasErroresImportacion.set([]);
    this.instanciasAdvertenciasHorario.set([]);

    const reader = new FileReader();
    reader.onload = (e: any) => {
      try {
        const data = new Uint8Array(e.target.result);
        const workbook = XLSX.read(data, { type: 'array' });
        const normalizarEncabezado = (valor: unknown): string => this._normalizar(this._textoCelda(valor)).replace(/[^a-z0-9]/g, '');
        const sheetName = workbook.SheetNames.find(name => {
          const normalizado = normalizarEncabezado(name);
          return normalizado === '2dainstancia' || normalizado === 'segundainstancia';
        }) || workbook.SheetNames[0];

        if (!sheetName) {
          this.instanciasErroresImportacion.set(['El archivo no contiene hojas para importar.']);
          return;
        }

        const filas = XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], {
          header: 1,
          raw: true,
          defval: ''
        }) as any[][];
        const indiceEncabezado = filas.slice(0, 15).findIndex(row => {
          const encabezados = row.map(normalizarEncabezado);
          return encabezados.some(valor => valor.includes('codigomateria') || valor === 'codigo')
            && encabezados.some(valor => valor.includes('grupo'))
            && encabezados.some(valor => valor.includes('fecha'));
        });

        if (indiceEncabezado < 0) {
          this.instanciasErroresImportacion.set(['No se encontró la fila de encabezados. Descarga y completa la plantilla oficial de 2da Instancia.']);
          this._mostrarToast('El archivo no tiene el formato de 2da Instancia.');
          return;
        }

        const encabezados = filas[indiceEncabezado].map(normalizarEncabezado);
        const buscarColumna = (alias: string[]): number => encabezados.findIndex(encabezado => alias.some(valor => encabezado === valor || encabezado.includes(valor)));
        const columnas = {
          codigo: buscarColumna(['codigomateria', 'codigo']),
          grupo: buscarColumna(['grupo']),
          semana: buscarColumna(['semana']),
          fecha: buscarColumna(['fecha']),
          horaInicio: buscarColumna(['horainicio', 'inicio']),
          horaFin: buscarColumna(['horafin', 'fin'])
        };
        const columnasObligatorias: Array<[string, number]> = [
          ['Código Materia', columnas.codigo],
          ['Grupo', columnas.grupo],
          ['Fecha', columnas.fecha],
          ['Hora Inicio', columnas.horaInicio],
          ['Hora Fin', columnas.horaFin]
        ];
        const columnaFaltante = columnasObligatorias.find(([, indice]) => indice < 0);
        if (columnaFaltante) {
          this.instanciasErroresImportacion.set([`Falta la columna obligatoria '${columnaFaltante[0]}'. Descarga la plantilla oficial para corregir el archivo.`]);
          this._mostrarToast('Faltan columnas obligatorias en el Excel.');
          return;
        }

        const sede = this.sedeSeleccionada();
        const carrera = this.carreraSeleccionada();
        const items: InstanciaImportacionItem[] = [];
        const errores: string[] = [];
        const advertencias: AdvertenciaHorarioImportacion[] = [];
        const gruposConSegundaInstanciaActiva = new Set<string>(
          this.examenes()
            .filter(ex => ex.tipo === '2da Instancia' && ex.estado !== 'SUSPENDIDO')
            .map(ex => this._claveVersion(ex.seaGroupId, '2da Instancia'))
        );
        const gruposEnArchivo = new Set<string>();

        filas.slice(indiceEncabezado + 1).forEach((row, indiceFila) => {
          const filaExcel = indiceEncabezado + indiceFila + 2;
          const filaVacia = row.every(valor => this._textoCelda(valor) === '');
          if (filaVacia) return;

          const codigo = this._textoCelda(row[columnas.codigo]);
          const grupoCodigo = this._textoCelda(row[columnas.grupo]);
          const fecha = this._leerFechaExcel(row[columnas.fecha]);
          const horaInicio = this._leerHoraExcel(row[columnas.horaInicio]);
          const horaFin = this._leerHoraExcel(row[columnas.horaFin]);
          const semanaTexto = columnas.semana >= 0 ? this._textoCelda(row[columnas.semana]) : '1';
          const semana = Number(semanaTexto) || 1;

          if (!codigo || !grupoCodigo || !fecha.iso || !horaInicio || !horaFin) {
            errores.push(`Fila ${filaExcel}: completa código, grupo, fecha, hora inicio y hora fin con formatos válidos.`);
            return;
          }

          const inicioMinutos = this._horaAMinutos(horaInicio);
          const finMinutos = this._horaAMinutos(horaFin);
          if (inicioMinutos === null || finMinutos === null || finMinutos <= inicioMinutos) {
            errores.push(`Fila ${filaExcel}: la hora fin debe ser posterior a la hora inicio y usar el formato HH:MM.`);
            return;
          }

          const materia = this.materias().find(item => this._normalizar(item.courseCode) === this._normalizar(codigo));
          const grupo = materia
            ? this.grupos().find(item => item.syllabusCourseId === materia.syllabusCourseId && this._normalizar(item.code) === this._normalizar(grupoCodigo))
            : undefined;
          if (!materia) {
            errores.push(`Fila ${filaExcel}: el código de asignatura '${codigo}' no existe en la carrera seleccionada.`);
            return;
          }
          if (!grupo) {
            errores.push(`Fila ${filaExcel}: el grupo '${grupoCodigo}' no existe para ${materia.courseCode}.`);
            return;
          }

          const claveVersion = this._claveVersion(grupo.groupId, '2da Instancia');
          if (gruposConSegundaInstanciaActiva.has(claveVersion)) {
            errores.push(`Fila ${filaExcel}: el grupo ${grupo.code} de ${materia.courseCode} ya tiene una 2da Instancia registrada. Solo se permite una por grupo.`);
            return;
          }
          if (gruposEnArchivo.has(claveVersion)) {
            errores.push(`Fila ${filaExcel}: la 2da Instancia de ${materia.courseCode} y grupo ${grupo.code} está repetida en el archivo. Solo se permite una por grupo.`);
            return;
          }

          const version = 1;
          const horarioImportado = `${horaInicio} - ${horaFin}`;
          const horarios = grupo.schedules || [];
          const diaFecha = this._diaSemanaDeFecha(fecha.iso);
          const horarioOficial = horarios.find(horario => this._diaSemanaCodigo(horario.day) === diaFecha) || horarios[0];
          advertencias.push(...this._evaluarHorarioImportacion(
            filaExcel,
            materia.courseName || materia.courseCode,
            grupo,
            '2da Instancia',
            fecha.iso,
            horaInicio,
            horarioImportado,
            true
          ));

          const item: RolExamenItem = {
            id: this._crearRolId(grupo.groupId, '2da Instancia', fecha.iso, version),
            seaGroupId: grupo.groupId,
            seaSyllabusCourseId: materia.syllabusCourseId,
            sedeCode: sede?.code,
            careerCode: carrera?.careerCode,
            codigo: materia.courseCode,
            materia: materia.courseName,
            semestre: materia.semester || 1,
            grupo: grupo.code,
            tipoClase: grupo.classType || 'TA',
            docenteNombre: this._nombreDocenteOficial(grupo),
            docenteCI: grupo.teacherIdentityNumber || '',
            tipo: '2da Instancia',
            version,
            estado: 'PROGRAMADO',
            modalidad: 'PRESENCIAL_CARTILLA',
            conCartilla: true,
            semana,
            dia: this._nombreDiaSemana(diaFecha),
            fecha: fecha.iso,
            fechaDisplay: fecha.display,
            horario: horarioImportado,
            aula: horarioOficial?.classroom || 'Por definir',
            campus: horarioOficial?.campus || 'Por definir'
          };
          items.push({ fila: filaExcel, item });
          gruposEnArchivo.add(claveVersion);
        });

        this.instanciasItemsImportados.set(items);
        this.instanciasErroresImportacion.set(errores);
        this.instanciasAdvertenciasHorario.set(advertencias);
        this._mostrarToast(`Archivo '${file.name}' leído: ${items.length} instancias listas, ${errores.length} observaciones y ${advertencias.length} advertencias.`);
      } catch (err) {
        console.error('Error al procesar archivo de 2da Instancia:', err);
        this.instanciasItemsImportados.set([]);
        this.instanciasAdvertenciasHorario.set([]);
        this.instanciasErroresImportacion.set(['No se pudo leer el archivo. Descarga y completa la plantilla oficial de 2da Instancia.']);
        this._mostrarToast('Error al leer el archivo de 2da Instancia.');
      }
    };
    reader.readAsArrayBuffer(file);
  }

  public procesarImportacionInstancias(): void {
    const importados = this.instanciasItemsImportados().map(registro => registro.item);
    if (importados.length === 0) return;

    this.cargando.set(true);
    forkJoin(importados.map(item => this._rolService.crear(this._toRequest(item)).pipe(
      map(rol => ({ rol, error: null as unknown })),
      catchError(error => of({ rol: null as RolExamenResponse | null, error }))
    ))).subscribe({
      next: resultados => {
        const creados = resultados.filter(resultado => resultado.rol).length;
        const fallidos = resultados.filter(resultado => resultado.error).length;
        this.cargando.set(false);
        this.cerrarModalSubirInstancias();
        this._cargarRolesOficiales();
        this._mostrarToast(fallidos > 0
          ? `${creados} instancias registradas y ${fallidos} rechazadas por el servidor.`
          : `${creados} roles de 2da Instancia registrados correctamente en PostgreSQL.`);
      },
      error: err => {
        this.cargando.set(false);
        this._mostrarToast(this._mensajeError(err, 'No se pudieron registrar las instancias.'));
      }
    });
  }

  public onArchivoExcelSeleccionado(event: any): void {
    const file = event.target.files[0];
    if (!file) return;

    const sede = this.sedeSeleccionada();
    const carrera = this.carreraSeleccionada();

    this.excelCargadoNombre.set(file.name);
    const reader = new FileReader();
    reader.onload = async (e: any) => {
      try {
        const data = new Uint8Array(e.target.result);
        const workbook = XLSX.read(data, { type: 'array' });
        const sheetName = workbook.SheetNames.find(name => this._normalizar(name) === this._normalizar('Rol de Examenes'));
        if (!sheetName) {
          this.excelItemsImportados.set([]);
          this.excelErroresImportacion.set(['No se encontró la hoja “Rol de Examenes”. Verifica que estés usando el archivo oficial de roles de examen.']);
          this.excelAdvertenciasHorario.set([]);
          this.excelAdvertenciasProgramacion.set([]);
          this._mostrarToast('El archivo no contiene la hoja oficial “Rol de Examenes”.');
          return;
        }

        const worksheet = workbook.Sheets[sheetName];
        const filas: any[][] = XLSX.utils.sheet_to_json(worksheet, {
          header: 1,
          raw: true,
          defval: ''
        }) as any[][];

        const items: RolExamenItem[] = [];
        const errores: string[] = [];
        const advertenciasHorario: AdvertenciaHorarioImportacion[] = [];
        const advertenciasProgramacion: AdvertenciaProgramacionImportacion[] = [];
        const clavesExactasDelArchivo = new Set<string>();
          const programacionesExistentesPorClave = new Map<string, RolExamenItem>();
          for (const existente of this.examenes()) {
            if (existente.estado === 'SUSPENDIDO') {
              continue;
            }
            const clave = this._claveVersion(existente.seaGroupId, existente.tipo);
            const registrada = programacionesExistentesPorClave.get(clave);
            if (!registrada || (existente.version || 0) > (registrada.version || 0)) {
              programacionesExistentesPorClave.set(clave, existente);
            }
          }

        // La plantilla oficial tiene cinco hojas y la hoja de roles empieza en la fila 12.
        // Se usan letras absolutas de Excel y se convierten al índice entregado por
        // sheet_to_json, porque algunas versiones conservan la columna A vacía y
        // otras comienzan el rango directamente en B.
        // Columnas oficiales: B materia, C código, D semestre, E grupo, F docente,
        // G:L contienen las fechas y horas de 1er Parcial, 2do Parcial y Final.
        const rangoHoja = XLSX.utils.decode_range(worksheet['!ref'] || 'A1');
        const indiceColumnaExcel = (letra: string): number => XLSX.utils.decode_col(letra) - rangoHoja.s.c;
        const columnasRol = {
          materia: indiceColumnaExcel('B'),
          codigo: indiceColumnaExcel('C'),
          semestre: indiceColumnaExcel('D'),
          grupo: indiceColumnaExcel('E'),
          docente: indiceColumnaExcel('F'),
          primerParcialFecha: indiceColumnaExcel('G'),
          primerParcialHora: indiceColumnaExcel('H'),
          segundoParcialFecha: indiceColumnaExcel('I'),
          segundoParcialHora: indiceColumnaExcel('J'),
          finalFecha: indiceColumnaExcel('K'),
          finalHora: indiceColumnaExcel('L')
        };
        // La 2da Instancia se carga exclusivamente mediante su plantilla.
        const examenesDeFila = (fila: any[]) => [
          { tipo: '1er Parcial' as RolExamenItem['tipo'], columnaFecha: columnasRol.primerParcialFecha, columnaHora: columnasRol.primerParcialHora },
          { tipo: '2do Parcial' as RolExamenItem['tipo'], columnaFecha: columnasRol.segundoParcialFecha, columnaHora: columnasRol.segundoParcialHora },
          { tipo: 'Final' as RolExamenItem['tipo'], columnaFecha: columnasRol.finalFecha, columnaHora: columnasRol.finalHora }
        ].map(examen => ({
          ...examen,
          fecha: this._leerFechaExcel(fila[examen.columnaFecha]),
          hora: this._leerHoraExcel(fila[examen.columnaHora]),
          valorHora: fila[examen.columnaHora]
        }));

        // La consulta global de grupos puede devolver una relación incompleta
        // entre la asignatura y su syllabusCourseId. Antes de validar el Excel,
        // se consultan en SEA, por asignatura, únicamente los grupos que aún no
        // están disponibles localmente. Así TA-01/TA-02 se resuelven contra la
        // relación oficial y no contra un texto aislado del archivo.
        const codigosArchivo = [...new Set(
          filas.slice(11)
            .map(row => this._textoCelda(row[columnasRol.codigo]))
            .filter(Boolean)
            .map(codigo => this._normalizar(codigo))
        )];
        const gruposRequeridosPorMateria = new Map<string, Set<string>>();
        for (const row of filas.slice(11)) {
          const codigo = this._normalizar(this._textoCelda(row[columnasRol.codigo]));
          const grupo = this._normalizar(this._textoCelda(row[columnasRol.grupo]));
          if (!codigo || !grupo) continue;
          const gruposRequeridos = gruposRequeridosPorMateria.get(codigo) || new Set<string>();
          gruposRequeridos.add(grupo);
          gruposRequeridosPorMateria.set(codigo, gruposRequeridos);
        }
        const materiasQueRequierenConsulta = codigosArchivo
          .map(codigo => this.materias().find(item => this._normalizar(item.courseCode) === codigo))
          .filter((materia): materia is Course => !!materia)
          .filter(materia => {
            const gruposMateria = this.grupos().filter(grupo =>
              this._normalizar(grupo.syllabusCourseId) === this._normalizar(materia.syllabusCourseId)
            );
            const gruposRequeridos = gruposRequeridosPorMateria.get(this._normalizar(materia.courseCode)) || new Set<string>();
            return ![...gruposRequeridos].every(codigoGrupo =>
              gruposMateria.some(grupo => this._normalizar(grupo.code) === codigoGrupo)
            );
          });

        if (materiasQueRequierenConsulta.length > 0 && sede && carrera) {
          this.cargando.set(true);
          const consultas = await firstValueFrom(from(materiasQueRequierenConsulta).pipe(
            mergeMap(materia => this._gateway.getGroups(
              '2-2026',
              sede.branchOfficeId,
              carrera.careerId,
              materia.syllabusCourseId,
              sede.code,
              carrera.careerCode
            ).pipe(catchError(() => of([] as GroupItem[]))), 6),
            toArray()
          ));
          const gruposConsultados = consultas.flat();
          if (gruposConsultados.length > 0) {
            const gruposPorId = new Map<string, GroupItem>();
            for (const grupo of [...this.grupos(), ...gruposConsultados]) {
              if (grupo.groupId) gruposPorId.set(grupo.groupId, grupo);
            }
            this.grupos.set([...gruposPorId.values()]);
          }
          this.cargando.set(false);
        }

        filas.slice(11).forEach((row, idx) => {
          const filaExcel = idx + 12;
          const materiaNombreArchivo = this._textoCelda(row[columnasRol.materia]);
          const codigo = this._textoCelda(row[columnasRol.codigo]);
          const grupoCodigo = this._textoCelda(row[columnasRol.grupo]);

          // Las filas completamente vacías al final de la plantilla no son errores.
          if (!materiaNombreArchivo && !codigo && !grupoCodigo) return;
          if (!codigo) {
            errores.push(`Fila ${filaExcel}: falta el código de la asignatura.`);
            return;
          }

          const materia = this.materias().find(item => this._normalizar(item.courseCode) === this._normalizar(codigo));
          const grupo = materia
            ? this.grupos().find(item =>
              this._normalizar(item.syllabusCourseId) === this._normalizar(materia.syllabusCourseId)
                && this._normalizar(item.code) === this._normalizar(grupoCodigo))
            : undefined;

          if (!materia) {
            errores.push(`Fila ${filaExcel}: el código de asignatura '${codigo}' no existe en la carrera seleccionada.`);
            return;
          }
          if (!grupo) {
            errores.push(`Fila ${filaExcel}: el grupo '${grupoCodigo || '(vacío)'}' no existe para ${materia.courseCode}.`);
            return;
          }

          const schedule = grupo.schedules?.[0];
          let rolesGeneradosEnFila = 0;
          let rolesOmitidosPorProgramacion = 0;
          const tieneDatosDeExamenGeneral = [
            columnasRol.primerParcialFecha,
            columnasRol.primerParcialHora,
            columnasRol.segundoParcialFecha,
            columnasRol.segundoParcialHora,
            columnasRol.finalFecha,
            columnasRol.finalHora
          ].some(columna => {
            const valor = row[columna];
            return valor !== null && valor !== undefined && this._textoCelda(valor) !== '';
          });
          for (const examen of examenesDeFila(row)) {
            if (!examen.fecha.iso) {
              const fechaInformada = row[examen.columnaFecha] !== null
                && row[examen.columnaFecha] !== undefined
                && this._textoCelda(row[examen.columnaFecha]) !== '';
              const horaInformada = row[examen.columnaHora] !== null
                && row[examen.columnaHora] !== undefined
                && this._textoCelda(row[examen.columnaHora]) !== '';
              if (fechaInformada || horaInformada) {
                errores.push(`Fila ${filaExcel}: no se registró una fecha válida para ${examen.tipo} de ${materia.courseCode}.`);
              }
              continue;
            }

            const claveVersion = this._claveVersion(grupo.groupId, examen.tipo);
            const claveExacta = `${claveVersion}|${examen.fecha.iso}`;
            if (clavesExactasDelArchivo.has(claveExacta)) {
              errores.push(`Fila ${filaExcel}: ${examen.tipo} de ${materia.courseCode} y grupo ${grupo.code} está repetido en el archivo.`);
              continue;
            }
            const programacionExistente = programacionesExistentesPorClave.get(claveVersion);
            const puedeActualizarProgramacion = programacionExistente
              && (programacionExistente.estado === 'PROGRAMADO' || programacionExistente.estado === 'VALIDADO');
            if (programacionExistente && !puedeActualizarProgramacion) {
              rolesOmitidosPorProgramacion++;
              const fechaRegistrada = programacionExistente.fechaDisplay || programacionExistente.fecha || 'fecha registrada';
              advertenciasProgramacion.push({
                fila: filaExcel,
                materia: materia.courseName || materia.courseCode,
                grupo: grupo.code,
                tipo: examen.tipo,
                mensaje: `La programación existente (${fechaRegistrada}) está en estado ${programacionExistente.estado}. No se modificará desde el Excel porque el examen ya avanzó en el flujo.`
              });
              continue;
            }

            if (programacionExistente) {
              const fechaRegistrada = programacionExistente.fechaDisplay || programacionExistente.fecha || 'fecha registrada';
              advertenciasProgramacion.push({
                fila: filaExcel,
                materia: materia.courseName || materia.courseCode,
                grupo: grupo.code,
                tipo: examen.tipo,
                mensaje: `Se actualizará la programación existente (${fechaRegistrada}) porque está en estado ${programacionExistente.estado}. La nueva fecha y horario del Excel reemplazarán los datos programados.`
              });
            }

            const version = programacionExistente?.version || 1;
            const id = programacionExistente?.id || this._crearRolId(grupo.groupId, examen.tipo, examen.fecha.iso, version);

          const horario = examen.hora || (schedule ? `${schedule.startTime} - ${schedule.endTime}` : 'Por definir');
            const celdaHoraTieneContenido = examen.valorHora !== null
              && examen.valorHora !== undefined
              && this._textoCelda(examen.valorHora) !== '';
            advertenciasHorario.push(...this._evaluarHorarioImportacion(
              filaExcel,
              materia.courseName || materia.courseCode,
              grupo,
              examen.tipo,
              examen.fecha.iso,
              examen.hora,
              horario,
              celdaHoraTieneContenido
            ));
            items.push({
              id,
              seaGroupId: grupo.groupId,
              seaSyllabusCourseId: materia.syllabusCourseId,
              sedeCode: sede?.code,
              careerCode: carrera?.careerCode,
              codigo: materia.courseCode,
              materia: materia.courseName,
              semestre: materia.semester || 1,
              grupo: grupo.code,
              tipoClase: grupo.classType || 'TA',
              docenteNombre: this._nombreDocenteOficial(grupo),
              docenteCI: grupo.teacherIdentityNumber || '',
              tipo: examen.tipo,
              version,
              estado: programacionExistente?.estado || 'PROGRAMADO',
              modalidad: programacionExistente?.modalidad || 'PRESENCIAL_CARTILLA',
              conCartilla: programacionExistente?.conCartilla ?? true,
              semana: 1,
              dia: this._nombreDiaDeFecha(examen.fecha.iso),
              fecha: examen.fecha.iso,
              fechaDisplay: examen.fecha.display,
              horario,
              aula: schedule?.classroom || 'Por definir',
              campus: schedule?.campus || 'Por definir'
            });
            clavesExactasDelArchivo.add(claveExacta);
            rolesGeneradosEnFila++;
          }

          if (rolesGeneradosEnFila === 0 && rolesOmitidosPorProgramacion === 0 && tieneDatosDeExamenGeneral) {
            errores.push(`Fila ${filaExcel}: no se pudo generar ningún examen porque faltan fechas válidas.`);
          }
        });

        this.excelItemsImportados.set(items);
        this.excelErroresImportacion.set(errores);
        this.excelAdvertenciasHorario.set(advertenciasHorario);
        this.excelAdvertenciasProgramacion.set(advertenciasProgramacion);
        this._mostrarToast(`Archivo '${file.name}' leído: ${items.length} registros listos, ${advertenciasProgramacion.length} programaciones existentes y ${errores.length} observaciones.`);
      } catch (err) {
        console.error('Error al procesar archivo Excel:', err);
        this.excelAdvertenciasHorario.set([]);
        this.excelAdvertenciasProgramacion.set([]);
        this._mostrarToast('Error al leer el archivo Excel.');
      }
    };
    reader.readAsArrayBuffer(file);
  }

  public procesarImportacionExcel(): void {
    const importados = this.excelItemsImportados();
    if (importados.length === 0) return;

    this.cargando.set(true);
    const idsActualizables = new Set(
      this.examenes()
        .filter(item => item.estado === 'PROGRAMADO' || item.estado === 'VALIDADO')
        .map(item => item.id)
    );
    const guardar$ = from(importados).pipe(
      mergeMap(item => {
        const request = this._toRequest(item, true);
        const operacion = idsActualizables.has(item.id)
          ? this._rolService.actualizar(item.id, request)
          : this._rolService.crear(request);
        return operacion.pipe(
        map(rol => ({ rol, error: null as unknown })),
        catchError(error => of({ rol: null as RolExamenResponse | null, error }))
        );
      }, 6),
      toArray()
    );

    guardar$.subscribe({
      next: resultados => {
        const procesados = resultados.filter(resultado => resultado.rol).map(resultado => resultado.rol!);
        const actualizados = procesados.filter(rol => idsActualizables.has(rol.id)).length;
        const creados = procesados.length - actualizados;
        const fallidos = resultados.filter(resultado => resultado.error);
        this.cargando.set(false);
        this.cerrarModalSubirExcel();
        this._cargarRolesOficiales();
        if (fallidos.length > 0) {
          this._mostrarToast(`${creados} exámenes creados, ${actualizados} actualizados y ${fallidos.length} rechazados por el servidor.`);
        } else if (actualizados > 0) {
          this._mostrarToast(`${creados} exámenes creados y ${actualizados} actualizados correctamente en PostgreSQL.`);
        } else {
          this._mostrarToast(`${creados} exámenes registrados correctamente en PostgreSQL.`);
        }
      },
      error: err => {
        this.cargando.set(false);
        this._mostrarToast(this._mensajeError(err, 'No se pudieron registrar los roles de examen.'));
        this._cargarRolesOficiales();
      }
    });
  }

  // Métodos de Solicitud de Modificación (Director) y Aprobación (Vicerrector)
  public cargarSolicitudesModificacion(): void {
    if (this.esVicerrector()) {
      this._solicitudesService.obtenerPendientesVicerrector().subscribe({
        next: lista => {
          this.solicitudesPendientesVicerrector.set(lista || []);
          const mapa = new Map<string, SolicitudModificacionResponse>();
          (lista || []).forEach(s => mapa.set(s.rolExamenId, s));
          this.solicitudesPendientesPorRol.set(mapa);
        },
        error: () => {}
      });
    } else if (this.esDirectorCarrera()) {
      this._solicitudesService.obtenerMisSolicitudes().subscribe({
        next: lista => {
          const mapa = new Map<string, SolicitudModificacionResponse>();
          (lista || []).filter(s => s.estado === 'PENDIENTE').forEach(s => mapa.set(s.rolExamenId, s));
          this.solicitudesPendientesPorRol.set(mapa);
        },
        error: () => {}
      });
    }
  }

  public tieneSolicitudPendiente(row: RolExamenItem): boolean {
    return this.solicitudesPendientesPorRol().has(row.id);
  }

  public getSolicitudPendiente(row: RolExamenItem): SolicitudModificacionResponse | undefined {
    return this.solicitudesPendientesPorRol().get(row.id);
  }

  public puedeSolicitarModificacion(row: RolExamenItem): boolean {
    if (!this.esDirectorCarrera() && !this.esAdministrador()) return false;
    if (this.tieneSolicitudPendiente(row)) return false;
    const estado = (row.estado || '').toUpperCase();
    return estado === 'PROGRAMADO' || estado === 'VALIDADO' || estado === 'GENERADO' || estado === 'IMPRESO';
  }

  public fechaMinimaSolicitud(): string {
    const hoy = new Date();
    const yyyy = hoy.getFullYear();
    const mm = String(hoy.getMonth() + 1).padStart(2, '0');
    const dd = String(hoy.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }

  public abrirModalSolicitar(row: RolExamenItem): void {
    this.examenParaSolicitud.set(row);
    const minFecha = this.fechaMinimaSolicitud();
    if (row.fecha && row.fecha >= minFecha) {
      this.solicitudFechaPropuesta = row.fecha;
    } else {
      this.solicitudFechaPropuesta = minFecha;
    }
    this.solicitudHorarioPropuesto = row.horario || '08:00';
    this.solicitudModalidadPropuesta = row.modalidad || 'PRESENCIAL_CARTILLA';
    this.solicitudMotivo = '';
    this.modalSolicitudAbierta.set(true);
  }

  public cerrarModalSolicitar(): void {
    this.modalSolicitudAbierta.set(false);
    this.examenParaSolicitud.set(null);
    this.solicitudMotivo = '';
  }

  public enviarSolicitudModificacion(): void {
    const examen = this.examenParaSolicitud();
    if (!examen) return;

    if (!this.solicitudFechaPropuesta) {
      this._mostrarToast('Debes seleccionar una fecha propuesta.');
      return;
    }
    const minFecha = this.fechaMinimaSolicitud();
    if (this.solicitudFechaPropuesta < minFecha) {
      this._mostrarToast(`La fecha propuesta no puede ser anterior a la fecha actual (${minFecha}).`);
      return;
    }
    if (!this.solicitudHorarioPropuesto.trim()) {
      this._mostrarToast('Debes ingresar un horario propuesto.');
      return;
    }
    if (!this.solicitudMotivo || this.solicitudMotivo.trim().length < 10) {
      this._mostrarToast('El motivo de la solicitud es obligatorio y debe tener al menos 10 caracteres explicativos.');
      return;
    }

    this.enviandoSolicitud.set(true);
    this._solicitudesService.crearSolicitud({
      rolExamenId: examen.id,
      fechaPropuesta: this.solicitudFechaPropuesta,
      horarioPropuesto: this.solicitudHorarioPropuesto.trim(),
      modalidadPropuesta: this.solicitudModalidadPropuesta,
      motivo: this.solicitudMotivo.trim()
    }).subscribe({
      next: (resp) => {
        this.enviandoSolicitud.set(false);
        this.cerrarModalSolicitar();
        this.solicitudesPendientesPorRol.update(mapa => {
          const nuevoMapa = new Map(mapa);
          nuevoMapa.set(examen.id, resp);
          return nuevoMapa;
        });
        this._mostrarToast('Solicitud enviada a Vicerrectorado con éxito.');
      },
      error: (err) => {
        this.enviandoSolicitud.set(false);
        const msg = err?.error?.message || 'Error al enviar la solicitud de modificación.';
        this._mostrarToast(msg);
      }
    });
  }

  public verDetalleSolicitud(sol: SolicitudModificacionResponse): void {
    this.solicitudSeleccionada.set(sol);
    this.modalDetalleSolicitudAbierta.set(true);
  }

  public cerrarModalDetalle(): void {
    this.modalDetalleSolicitudAbierta.set(false);
    this.solicitudSeleccionada.set(null);
  }

  public abrirBandejaVicerrector(): void {
    this.modalBandejaVicerrectorAbierta.set(true);
  }

  public cerrarBandejaVicerrector(): void {
    this.modalBandejaVicerrectorAbierta.set(false);
  }

  public aprobarSolicitudVicerrector(sol: SolicitudModificacionResponse): void {
    if (!confirm(`¿Confirmas la APROBACIÓN de reprogramación de ${sol.materiaNombre} (${sol.grupo}) para el ${sol.fechaPropuesta} a las ${sol.horarioPropuesto}?`)) {
      return;
    }
    this.procesandoResolucionId.set(sol.id);
    this._solicitudesService.resolverSolicitud(sol.id, { aprobado: true }).subscribe({
      next: () => {
        this.procesandoResolucionId.set(null);
        this.solicitudesPendientesVicerrector.update(list => list.filter(item => item.id !== sol.id));
        this.solicitudesPendientesPorRol.update(mapa => {
          const nuevoMapa = new Map(mapa);
          nuevoMapa.delete(sol.rolExamenId);
          return nuevoMapa;
        });
        this._cargarRolesOficiales();
        this._mostrarToast(`Solicitud APROBADA. El examen de ${sol.materiaNombre} fue reprogramado.`);
      },
      error: err => {
        this.procesandoResolucionId.set(null);
        this._mostrarToast(err?.error?.message || 'Error al aprobar la solicitud.');
      }
    });
  }

  public abrirModalRechazoVicerrector(sol: SolicitudModificacionResponse): void {
    this.solicitudParaRechazarVicerrector.set(sol);
    this.observacionRechazoVicerrector = '';
    this.modalRechazoVicerrectorAbierta.set(true);
  }

  public cerrarModalRechazoVicerrector(): void {
    this.modalRechazoVicerrectorAbierta.set(false);
    this.solicitudParaRechazarVicerrector.set(null);
    this.observacionRechazoVicerrector = '';
  }

  public confirmarRechazoVicerrector(): void {
    const sol = this.solicitudParaRechazarVicerrector();
    if (!sol) return;

    this.procesandoResolucionId.set(sol.id);
    this._solicitudesService.resolverSolicitud(sol.id, {
      aprobado: false,
      observacion: this.observacionRechazoVicerrector.trim() || undefined
    }).subscribe({
      next: () => {
        this.procesandoResolucionId.set(null);
        this.solicitudesPendientesVicerrector.update(list => list.filter(item => item.id !== sol.id));
        this.solicitudesPendientesPorRol.update(mapa => {
          const nuevoMapa = new Map(mapa);
          nuevoMapa.delete(sol.rolExamenId);
          return nuevoMapa;
        });
        this.cerrarModalRechazoVicerrector();
        this._mostrarToast(`Solicitud RECHAZADA para ${sol.materiaNombre}.`);
      },
      error: err => {
        this.procesandoResolucionId.set(null);
        this._mostrarToast(err?.error?.message || 'Error al rechazar la solicitud.');
      }
    });
  }

  public abrirModalAnadirManual(): void {
    if (!this.esAdministrador() && !this.esResponsable() && !this.esDirectorCarrera() && !this.esVicerrector()) {
      this._mostrarToast('No tienes permiso para registrar exámenes en el rol de examen.');
      return;
    }
    if (this.esVicerrector() && !this.puedeEditarRolesVicerrector()) {
      this._mostrarToast('Tu cuenta de Vicerrectorado está en modo Solo Lectura. No tienes permiso para registrar exámenes.');
      return;
    }
    this.itemEditando.set(null);
    this.modoSoloSegundaInstancia.set(false);
    const mats = this.materias();
    if (mats.length > 0) {
      this.onMateriaFormChange(mats[0].syllabusCourseId);
    } else {
      this.formMateriaObj.set(null);
      this.formGrupoObj.set(null);
    }
    this.formTipo = this._configuracionService.resolverParcialDisplayCorto();
    const fDesde = this.filtroFechaDesde();
    if (fDesde && !this.estaFechaBloqueadaPorCandado(fDesde)) {
      this.formFecha = fDesde;
    } else if (!this.esAdministrador() && !this.esVicerrector() && !this.esDirectorCarrera()) {
      this.formFecha = this.fechaMinimaReprogramacion();
    } else {
      this.formFecha = '';
    }
    this._establecerHorarioFormulario(this.formGrupoObj());
    this.formModalidad = 'PRESENCIAL_CARTILLA';
    this.dialogFormulario.set(true);
  }

  public abrirModalEditar(item: RolExamenItem): void {
    if (!this.puedeEditar(item)) {
      this._mostrarToast(this.getTooltipEditar(item) || 'No tienes permiso para editar este examen.');
      return;
    }
    this.itemEditando.set(item);
    this.modoSoloSegundaInstancia.set(false);
    this.cargandoGrupoFormulario.set(false);
    const mat = this.materias().find(m => m.syllabusCourseId === item.seaSyllabusCourseId)
      || this.materias().find(m => m.courseCode === item.codigo)
      || null;
    this.formMateriaObj.set(mat);
    const grp = this._resolverGrupoFormulario(mat, item);
    this.formGrupoObj.set(grp);
    this.formTipo = item.tipo;
    this.formFecha = item.fecha;
    this._establecerHorarioFormulario(grp, item.horario);
    this.formModalidad = item.modalidad === 'VIRTUAL'
      ? 'VIRTUAL'
      : item.modalidad === 'PRESENCIAL_CARTILLA'
        ? 'PRESENCIAL_CARTILLA'
        : 'PRESENCIAL_SIN_CARTILLA';
    this.dialogFormulario.set(true);

    // La tabla puede cargarse antes que el catálogo de grupos. En ese caso,
    // completa el grupo por asignatura y vuelve a enlazar el docente oficial
    // sin obligar al usuario a pulsar manualmente el grupo.
    if (mat && !grp) {
      this._cargarGrupoParaFormulario(mat, item);
    }
  }

  public abrirModalSegundaInstanciaIndividual(): void {
    if (!this.puedeVerBotonProgramarSegundaInstancia() && !this.esAdministrador() && !this.esResponsable()) {
      this._mostrarToast('No tienes permiso para programar 2das Instancias.');
      return;
    }
    this.itemEditando.set(null);
    this.modoSoloSegundaInstancia.set(true);
    const mats = this.materias();
    if (mats.length > 0) {
      this.onMateriaFormChange(mats[0].syllabusCourseId);
    } else {
      this.formMateriaObj.set(null);
      this.formGrupoObj.set(null);
    }
    this.formTipo = '2da Instancia';
    this.formFecha = '2026-12-21';
    this.formModalidad = 'PRESENCIAL_CARTILLA';
    this._establecerHorarioFormulario(this.formGrupoObj());
    this.formHoraFin = this._sumarMinutosHora(this.formHoraInicio, 90);
    this.dialogFormulario.set(true);
  }

  public onHoraInicioChange(valor: string): void {
    this.formHoraInicio = valor;
    if (this.modoSoloSegundaInstancia()) {
      this.formHoraFin = this._sumarMinutosHora(valor, 90);
    }
  }

  public cerrarModalFormulario(): void {
    this.dialogFormulario.set(false);
    this.modoSoloSegundaInstancia.set(false);
  }

  public guardarExamenModal(): void {
    const edit = this.itemEditando();
    if (!this.esAdministrador() && !this.esVicerrector() && !this.esDirectorCarrera()) {
      if (edit && this.estaBloqueadoPorCandado(edit)) {
        this._mostrarToast(`No se puede modificar un examen que está dentro del candado de ${this.horasCandado72()} horas.`);
        return;
      }
      if (this.estaFechaBloqueadaPorCandado(this.formFecha, this.formHoraInicio)) {
        this._mostrarToast(`No se puede programar el examen: la fecha y hora seleccionada se encuentra dentro del candado de seguridad de ${this.horasCandado72()} horas.`);
        return;
      }
    }
    const mat = this.formMateriaObj();
    if (!mat) {
      this._mostrarToast('Por favor selecciona una materia.');
      return;
    }

    const sede = this.sedeSeleccionada();
    const carrera = this.carreraSeleccionada();
    const grp = this.formGrupoObj();
    if (!sede || !carrera) {
      this._mostrarToast('Selecciona una sede y una carrera oficiales.');
      return;
    }
    if (!grp || grp.syllabusCourseId !== mat.syllabusCourseId) {
      this._mostrarToast('Selecciona un grupo oficial para la materia.');
      return;
    }
    if (!this.formFecha) {
      this._mostrarToast('La fecha del examen es obligatoria.');
      return;
    }
    if (!this.formHoraInicio || !this.formHoraFin) {
      this._mostrarToast('La hora de inicio y conclusión del examen son obligatorias.');
      return;
    }
    const inicioMinutos = this._horaAMinutos(this.formHoraInicio);
    const finMinutos = this._horaAMinutos(this.formHoraFin);
    if (inicioMinutos === null || finMinutos === null || inicioMinutos >= finMinutos) {
      this._mostrarToast('La hora de conclusión debe ser posterior a la hora de inicio.');
      return;
    }
    const sch = grp && grp.schedules && grp.schedules.length > 0 ? grp.schedules[0] : null;

    let fechaDisp = 'Por Programar';
    if (this.formFecha) {
      const p = this.formFecha.split('-');
      if (p.length === 3) {
        fechaDisp = `${p[2]}/${p[1]}/${p[0]}`;
      }
    }

    const soloSegunda = this.modoSoloSegundaInstancia();
    const tipoFinal = soloSegunda ? '2da Instancia' : this.formTipo;
    const modalidadFinal = soloSegunda ? 'PRESENCIAL_CARTILLA' : this.formModalidad;
    const horaFinFinal = soloSegunda ? this._sumarMinutosHora(this.formHoraInicio, 90) : this.formHoraFin;
    this.formTipo = tipoFinal;
    this.formModalidad = modalidadFinal;
    this.formHoraFin = horaFinFinal;
    const conCartilla = modalidadFinal === 'PRESENCIAL_CARTILLA';
    const item: RolExamenItem = {
      id: edit?.id || this._crearRolId(grp.groupId, tipoFinal, this.formFecha),
      seaGroupId: grp.groupId,
      seaSyllabusCourseId: mat.syllabusCourseId,
      sedeCode: sede.code,
      careerCode: carrera.careerCode,
      codigo: mat.courseCode,
      materia: mat.courseName,
      semestre: mat.semester || 1,
      grupo: grp.code,
      tipoClase: grp.classType || 'TA',
      docenteNombre: grp.teacherName || this._nombreDocenteOficial(grp),
      docenteCI: grp.teacherIdentityNumber || '',
      tipo: tipoFinal,
      version: edit?.version || this._siguienteVersionLocal(grp.groupId, tipoFinal),
      estado: 'PROGRAMADO',
      modalidad: modalidadFinal,
      conCartilla,
      semana: soloSegunda ? 20 : (edit?.semana || 1),
      // El día mostrado debe corresponder a la fecha del examen. El horario
      // se registra desde el formulario; el aula y campus siguen proviniendo
      // del grupo oficial de SEA.
      dia: this._nombreDiaDeFecha(this.formFecha),
      fecha: this.formFecha,
      fechaDisplay: fechaDisp,
      horario: `${this.formHoraInicio} - ${horaFinFinal}`,
      aula: sch?.classroom || edit?.aula || 'Por definir',
      campus: sch?.campus || edit?.campus || 'Por definir'
    };

    if (!edit && this.formTipo === '2da Instancia') {
      if (this.esDirectorCarrera() && !this.permitirDirectorSegundaInstancia()) {
        this._mostrarToast('La programación de 2das Instancias para Directores de Carrera está deshabilitada en Administración.');
        return;
      }
      const yaExiste = this.examenes().some(
        ex => ex.seaGroupId === grp.groupId && ex.tipo === '2da Instancia' && ex.estado !== 'SUSPENDIDO'
      );
      if (yaExiste) {
        this._mostrarToast(`El grupo ${grp.code} ya tiene una 2da Instancia activa. Solo se permite una por grupo.`);
        return;
      }
    }

    const request = this._toRequest(item);
    const operacion = edit
      ? this._rolService.actualizar(edit.id, request)
      : this._rolService.crear(request);

    this.cargando.set(true);
    operacion.subscribe({
      next: rol => {
        const persistido = this._mapearRolResponse(rol);
        this.examenes.update(items => edit
          ? items.map(actual => actual.id === persistido.id ? persistido : actual)
          : [persistido, ...items]);
        this.cargando.set(false);
        this.cerrarModalFormulario();
        this._mostrarToast(edit
          ? `Examen '${persistido.codigo}' actualizado en PostgreSQL.`
          : `Examen '${persistido.codigo} - ${persistido.materia}' registrado en PostgreSQL.`);
      },
      error: err => {
        this.cargando.set(false);
        this._mostrarToast(this._mensajeError(err, 'No se pudo guardar el examen en el servidor.'));
      }
    });
  }

  public async eliminarExamen(item: RolExamenItem): Promise<void> {
    if (!this.puedeEliminar(item)) {
      this._mostrarToast('No tienes permiso para eliminar este examen.');
      return;
    }
    if (!await this._feedback.confirmar(
      `¿Deseas eliminar el examen ${item.codigo} del rol de examen oficial?`,
      'Eliminar examen',
      'warning',
      'Eliminar'
    )) return;

    this._rolService.eliminar(item.id).subscribe({
      next: () => {
        this.examenes.update(items => items.filter(e => e.id !== item.id));
        this._mostrarToast(`Examen '${item.codigo}' eliminado de PostgreSQL.`);
      },
      error: err => this._mostrarToast(this._mensajeError(err, 'No se pudo eliminar el examen.'))
    });
  }

  public estaFechaBloqueadaPorCandado(fecha: string, horario?: string): boolean {
    if (!fecha) return false;
    const horasCandado = this.horasCandado72();
    let horaInicio = 8;
    let minutoInicio = 0;
    if (horario) {
      const match = horario.match(/(\d{1,2}):(\d{2})/);
      if (match) {
        horaInicio = parseInt(match[1], 10);
        minutoInicio = parseInt(match[2], 10);
      }
    }
    const p = fecha.split('-').map(Number);
    if (p.length !== 3) return false;
    const fechaInicio = new Date(p[0], p[1] - 1, p[2], horaInicio, minutoInicio);
    const limite = new Date(fechaInicio.getTime() - horasCandado * 3600 * 1000);
    return new Date() >= limite;
  }

  public estaBloqueadoPorCandado(item: RolExamenItem): boolean {
    return this.estaFechaBloqueadaPorCandado(item.fecha, item.horario);
  }

  public puedeEditar(item: RolExamenItem): boolean {
    if (this.esAdministrador() || this.esResponsable()) {
      return true;
    }
    if (this.esDirectorCarrera()) {
      if (!this.permitirDirectorEdicionRoles()) return false;
      return item.estado === 'PROGRAMADO' || item.estado === 'VALIDADO';
    }
    if (this.esVicerrector()) {
      if (!this.puedeEditarRolesVicerrector()) return false;
      return item.estado === 'PROGRAMADO' || item.estado === 'VALIDADO';
    }
    return (item.estado === 'PROGRAMADO' || item.estado === 'VALIDADO')
      && !this.estaBloqueadoPorCandado(item);
  }

  public puedeEliminar(item: RolExamenItem): boolean {
    if (this.esAdministrador() || this.esResponsable()) {
      return item.estado === 'PROGRAMADO' || item.estado === 'VALIDADO';
    }
    if (this.esDirectorCarrera()) {
      if (!this.permitirDirectorEdicionRoles()) return false;
      return item.estado === 'PROGRAMADO' || item.estado === 'VALIDADO';
    }
    if (this.esVicerrector()) {
      if (!this.puedeEditarRolesVicerrector()) return false;
      return item.estado === 'PROGRAMADO' || item.estado === 'VALIDADO';
    }
    return (item.estado === 'PROGRAMADO' || item.estado === 'VALIDADO')
      && !this.estaBloqueadoPorCandado(item);
  }

  public getTooltipEditar(item: RolExamenItem): string {
    if (this.esVicerrector() && !this.puedeEditarRolesVicerrector()) {
      return 'Tu cuenta de Vicerrectorado está en modo Solo Lectura. No tienes permiso para editar exámenes.';
    }
    if (this.esDirectorCarrera() && !this.permitirDirectorEdicionRoles()) {
      return 'La edición y registro de exámenes está deshabilitada para Directores de Carrera por política institucional.';
    }
    if (this.esDirectorCarrera() && (item.estado === 'GENERADO' || item.estado === 'IMPRESO')) {
      return `El examen está ${item.estado.toLowerCase()}. Usa el botón "Solicitar Cambio" para pedir la reprogramación a Vicerrectorado.`;
    }
    if (!this.esAdministrador() && !this.esVicerrector() && !this.esDirectorCarrera() && this.estaBloqueadoPorCandado(item)) {
      return `Bloqueado por candado de seguridad: faltan menos de ${this.horasCandado72()}h para el examen.`;
    }
    if (this.esAdministrador() && item.estado !== 'PROGRAMADO' && item.estado !== 'VALIDADO') {
      return `Editar fecha de examen en estado ${item.estado} (Acción auditada)`;
    }
    return 'Editar parámetros del examen';
  }

  public fechaMinimaReprogramacion(): string {
    if (this.esAdministrador() || this.esVicerrector() || this.esDirectorCarrera()) {
      return '2020-01-01';
    }
    const horas = this.horasCandado72();
    const d = new Date(Date.now() + horas * 3600 * 1000);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  public abrirModalReprogramarRango(): void {
    if (!this.esAdministrador()) {
      this._mostrarToast('Solo el administrador del sistema puede reprogramar masivamente.');
      return;
    }
    const c = this.carreraSeleccionada();
    this.rangoCarreraCodigo.set(c ? c.careerCode : '__TODAS_LAS_CARRERAS__');
    this.rangoFechaDesdeOrigen.set(this.filtroFechaDesde() || '');
    this.rangoFechaHastaOrigen.set(this.filtroFechaHasta() || '');
    this.rangoFechaNuevaInicio.set('');
    this.rangoMotivo.set('Suspensión de actividades académicas');
    this.dialogReprogramarRango.set(true);
  }

  public cerrarModalReprogramarRango(): void {
    this.dialogReprogramarRango.set(false);
  }

  public async procesarReprogramarRango(): Promise<void> {
    if (!this.esAdministrador()) return;
    const sede = this.sedeSeleccionada();
    const carreraCod = this.rangoCarreraCodigo();
    const desde = this.rangoFechaDesdeOrigen();
    const hasta = this.rangoFechaHastaOrigen();
    const nueva = this.rangoFechaNuevaInicio();
    if (!sede || !desde || !hasta || !nueva) {
      this._mostrarToast('Por favor completa todos los campos de fechas obligatorios.');
      return;
    }
    if (hasta < desde) {
      this._mostrarToast('La fecha "Hasta" no puede ser anterior a la fecha "Desde".');
      return;
    }
    const total = this.examenesEnRangoReprogramar().length;
    if (total === 0) {
      this._mostrarToast('No hay exámenes activos en el rango de fechas seleccionado.');
      return;
    }

    const cObj = this.carreras().find(c => c.careerCode === carreraCod);
    const ambitoTexto = cObj ? `la carrera ${cObj.careerName}` : 'todas las carreras de la sede';

    const confirmado = await this._feedback.confirmar(
      `¿Confirmas la reprogramación de ${total} exámenes de ${ambitoTexto}?`,
      'Reprogramar exámenes por rango',
      'warning',
      'Reprogramar'
    );
    if (!confirmado) return;

    this.reprogramandoRango.set(true);
    this._rolService.reprogramarRango({
      sedeCodigo: sede.code,
      carreraCodigo: carreraCod || '__TODAS_LAS_CARRERAS__',
      fechaDesdeOrigen: desde,
      fechaHastaOrigen: hasta,
      fechaNuevaInicio: nueva,
      motivo: this.rangoMotivo().trim()
    }).subscribe({
      next: res => {
        this.reprogramandoRango.set(false);
        this.cerrarModalReprogramarRango();
        this._mostrarToast(res.mensaje || `Se reprogramaron ${res.totalReprogramados} exámenes con éxito.`);
        this._cargarRolesOficiales();
      },
      error: err => {
        this.reprogramandoRango.set(false);
        this._mostrarToast(this._mensajeError(err, 'No se pudo realizar la reprogramación masiva.'));
      }
    });
  }

  public puedeEditarEliminar(item: RolExamenItem): boolean {
    return this.puedeEditar(item);
  }

  private _toRequest(item: RolExamenItem, importacion = false): RolExamenCreateRequest {
    const sede = this.sedeSeleccionada();
    const carrera = this.carreraSeleccionada();
    if (!sede || !carrera) {
      throw new Error('No existe contexto académico seleccionado.');
    }

    return {
      id: item.id,
      seaGroupId: item.seaGroupId,
      seaSyllabusCourseId: item.seaSyllabusCourseId,
      sedeCodigo: sede.code,
      sedeNombre: sede.name,
      carreraCodigo: carrera.careerCode,
      carreraNombre: carrera.careerName,
      materiaCodigo: item.codigo,
      materiaNombre: item.materia,
      semestre: item.semestre,
      grupo: item.grupo,
      tipoClase: item.tipoClase,
      tipoParcial: item.tipo,
      version: item.version,
      modalidad: item.modalidad || (item.conCartilla ? 'PRESENCIAL_CARTILLA' : 'PRESENCIAL_SIN_CARTILLA'),
      semana: item.semana,
      dia: item.dia,
      fecha: item.fecha,
      fechaDisplay: item.fechaDisplay,
      horario: item.horario,
      aula: item.aula,
      campus: item.campus,
      importacion
    };
  }

  private _mapearRolResponse(rol: RolExamenResponse): RolExamenItem {
    return {
      id: rol.id,
      seaGroupId: rol.seaGroupId,
      seaSyllabusCourseId: rol.seaSyllabusCourseId,
      sedeCode: rol.sedeCodigo,
      careerCode: rol.carreraCodigo,
      codigo: rol.materiaCodigo,
      materia: rol.materiaNombre,
      semestre: rol.semestre,
      grupo: rol.grupo,
      tipoClase: rol.tipoClase,
      docenteNombre: rol.docenteNombre,
      docenteCI: rol.docenteCi,
      tipo: rol.tipoParcial as RolExamenItem['tipo'],
      version: rol.version || 1,
      estado: rol.estadoFlujo as RolExamenItem['estado'],
      modalidad: rol.modalidad,
      conCartilla: rol.modalidad === 'PRESENCIAL_CARTILLA',
      semana: rol.semana,
      dia: rol.dia,
      fecha: rol.fecha,
      fechaDisplay: rol.fechaDisplay,
      horario: rol.horario,
      aula: rol.aula,
      campus: rol.campus,
      hashEncriptacion: rol.hashEncriptacion,
      fechaValidacion: rol.fechaValidacion,
      estudiantesInscritosCount: rol.estudiantesInscritosCount,
      cantidadRezagados: rol.cantidadRezagados ?? 0,
      tieneRezagados: rol.tieneRezagados === true,
      cantidadReprogramadosAgendados: rol.cantidadReprogramadosAgendados ?? 0,
      proximaFechaReprogramada: rol.proximaFechaReprogramada,
      proximoHorarioReprogramado: rol.proximoHorarioReprogramado,
      reprogramacionesAgendadas: rol.reprogramacionesAgendadas ?? []
    };
  }

  public puedeAgendarReprogramacion(row: RolExamenItem): boolean {
    if (!(this.esDirectorCarrera() || this.esAdministrador() || this.esResponsable())) {
      return false;
    }
    if (String(row.tipo || '').toUpperCase().includes('SEGUNDA') || String(row.tipo || '').toUpperCase().includes('2DA')) {
      return false;
    }
    return ['GENERADO', 'IMPRESO', 'ENTREGADO', 'DEVUELTO', 'PENDIENTE_NOTAS', 'CALIFICADO', 'CONFIRMADO'].includes(row.estado);
  }

  public abrirModalAgendarReprogramacion(row: RolExamenItem): void {
    this.examenParaAgendarReprogramacion.set(row);
    this.dialogAgendarReprogramacion.set(true);
  }

  public cerrarModalAgendarReprogramacion(): void {
    this.dialogAgendarReprogramacion.set(false);
    this.examenParaAgendarReprogramacion.set(null);
  }

  public alCambiarAgendaReprogramacion(): void {
    this._mostrarToast('Agenda de examen reprogramado actualizada.');
    this._cargarRolesOficiales();
  }

  public abrirModalDetalleRezagados(row: RolExamenItem): void {
    this.examenSeleccionadoRezagados.set(row);
    this.estudiantesRezagadosDetalle.set([]);
    this.cargandoDetalleRezagados.set(true);
    this.dialogDetalleRezagados.set(true);
    this._rolService.obtenerRezagados(row.id).subscribe({
      next: lista => {
        this.estudiantesRezagadosDetalle.set(lista || []);
        this.cargandoDetalleRezagados.set(false);
      },
      error: () => {
        this.cargandoDetalleRezagados.set(false);
        this._mostrarToast('No se pudo consultar el detalle de estudiantes reprogramados.');
      }
    });
  }

  public cerrarModalDetalleRezagados(): void {
    this.dialogDetalleRezagados.set(false);
    this.examenSeleccionadoRezagados.set(null);
    this.estudiantesRezagadosDetalle.set([]);
  }

  private _textoCelda(valor: unknown): string {
    return valor === null || valor === undefined ? '' : String(valor).trim();
  }

  private _leerFechaExcel(valor: unknown): { iso: string; display: string } {
    if (valor instanceof Date && !Number.isNaN(valor.getTime())) {
      const iso = `${valor.getFullYear()}-${String(valor.getMonth() + 1).padStart(2, '0')}-${String(valor.getDate()).padStart(2, '0')}`;
      return { iso, display: `${String(valor.getDate()).padStart(2, '0')}/${String(valor.getMonth() + 1).padStart(2, '0')}/${valor.getFullYear()}` };
    }

    if (typeof valor === 'number' && Number.isFinite(valor)) {
      const partes = XLSX.SSF.parse_date_code(valor);
      if (partes?.y && partes?.m && partes?.d) {
        const iso = `${partes.y}-${String(partes.m).padStart(2, '0')}-${String(partes.d).padStart(2, '0')}`;
        return { iso, display: `${String(partes.d).padStart(2, '0')}/${String(partes.m).padStart(2, '0')}/${partes.y}` };
      }
    }

    const texto = this._textoCelda(valor);
    const fechaLatam = texto.match(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})$/);
    if (fechaLatam) {
      const [, dia, mes, anio] = fechaLatam;
      return {
        iso: `${anio}-${mes.padStart(2, '0')}-${dia.padStart(2, '0')}`,
        display: `${dia.padStart(2, '0')}/${mes.padStart(2, '0')}/${anio}`
      };
    }

    const fechaIso = texto.match(/^(\d{4})[\/-](\d{1,2})[\/-](\d{1,2})/);
    if (fechaIso) {
      const [, anio, mes, dia] = fechaIso;
      return {
        iso: `${anio}-${mes.padStart(2, '0')}-${dia.padStart(2, '0')}`,
        display: `${dia.padStart(2, '0')}/${mes.padStart(2, '0')}/${anio}`
      };
    }

    const fechaTexto = texto
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/\./g, '')
      .replace(/\s+/g, ' ')
      .trim();
    const fechaConMes = fechaTexto.match(/^(\d{1,2})\s+(?:de\s+|del\s+)?([a-z]+)(?:\s+(?:de\s+|del\s+)?(\d{4}))?$/);
    if (fechaConMes) {
      const [, diaTexto, mesTexto, anioTexto] = fechaConMes;
      const meses: Record<string, number> = {
        ene: 1, enero: 1,
        feb: 2, febrero: 2,
        mar: 3, marzo: 3,
        abr: 4, abril: 4,
        may: 5, mayo: 5,
        jun: 6, junio: 6,
        jul: 7, julio: 7,
        ago: 8, agosto: 8,
        sep: 9, sept: 9, set: 9, septiembre: 9, setiembre: 9,
        oct: 10, octubre: 10,
        nov: 11, noviembre: 11,
        dic: 12, diciembre: 12
      };
      const mes = meses[mesTexto] ?? 0;
      const dia = Number(diaTexto);
      const anio = Number(anioTexto || this._anioGestionActiva());
      const fecha = new Date(Date.UTC(anio, mes - 1, dia));
      const fechaValida = mes && dia >= 1 && dia <= 31
        && fecha.getUTCFullYear() === anio
        && fecha.getUTCMonth() === mes - 1
        && fecha.getUTCDate() === dia;
      if (fechaValida) {
        const iso = `${anio}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
        return { iso, display: `${String(dia).padStart(2, '0')}/${String(mes).padStart(2, '0')}/${anio}` };
      }
    }

    return { iso: '', display: 'Por programar' };
  }

  private _anioGestionActiva(): number {
    const gestion = this.storage.gestionActiva();
    const anio = gestion.match(/(?:19|20)\d{2}/)?.[0];
    return Number(anio || new Date().getFullYear());
  }

  private _leerHoraExcel(valor: unknown): string {
    if (typeof valor === 'number' && Number.isFinite(valor)) {
      const partes = XLSX.SSF.parse_date_code(valor % 1);
      if (partes) return `${String(partes.H ?? partes.h ?? 0).padStart(2, '0')}:${String(partes.M ?? partes.m ?? 0).padStart(2, '0')}`;
    }

    const texto = this._textoCelda(valor);
    const hora = texto.match(/(\d{1,2}):(\d{2})/);
    return hora ? `${hora[1].padStart(2, '0')}:${hora[2]}` : '';
  }

  private _evaluarHorarioImportacion(
    fila: number,
    materia: string,
    grupo: GroupItem,
    tipo: string,
    fechaIso: string,
    horaImportada: string,
    horarioImportado: string,
    horaInformada: boolean
  ): AdvertenciaHorarioImportacion[] {
    const advertencias: AdvertenciaHorarioImportacion[] = [];
    const horarios = (grupo.schedules || []).filter(Boolean);
    const codigoClase = this._normalizar(grupo.classType || '');
    const codigoGrupo = this._normalizar(grupo.code || '');
    const esClaseTeoricaTa = codigoClase === 'ta' || codigoGrupo === 'ta' || codigoGrupo.startsWith('ta-');

    if (!esClaseTeoricaTa) {
      advertencias.push({
        severidad: 'AMARILLA',
        fila,
        materia,
        grupo: grupo.code || 'Sin grupo',
        tipo,
        mensaje: `el grupo está clasificado como ${grupo.classType || 'no TA'}, no como clase teórica TA.`
      });
    }

    if (horarios.length === 0) {
      advertencias.push({
        severidad: 'ROJA',
        fila,
        materia,
        grupo: grupo.code || 'Sin grupo',
        tipo,
        mensaje: 'no existe un horario oficial disponible en SEA para validar la fecha y la hora.'
      });
      return advertencias;
    }

    if (horaInformada && !horaImportada) {
      advertencias.push({
        severidad: 'ROJA',
        fila,
        materia,
        grupo: grupo.code || 'Sin grupo',
        tipo,
        mensaje: 'la hora informada en el Excel no pudo interpretarse; revisa el formato HH:MM.'
      });
    }

    const diaExamen = this._diaSemanaDeFecha(fechaIso);
    const horariosDelDia = horarios.filter(horario => this._diaSemanaCodigo(horario.day) === diaExamen);
    const horaExamen = this._horaAMinutos(horaImportada || horarioImportado);
    const horaValida = horaExamen !== null && horariosDelDia.some(horario => {
      const inicio = this._horaAMinutos(horario.startTime);
      const fin = this._horaAMinutos(horario.endTime);
      return inicio !== null && fin !== null && horaExamen >= inicio && horaExamen < fin;
    });

    if (horariosDelDia.length === 0) {
      advertencias.push({
        severidad: 'ROJA',
        fila,
        materia,
        grupo: grupo.code || 'Sin grupo',
        tipo,
        mensaje: `la fecha ${this._formatearFechaCorta(fechaIso)} cae en ${this._nombreDiaSemana(diaExamen)}, día que no coincide con el horario oficial del grupo.`
      });
    } else if (horaImportada && !horaValida) {
      const horariosEsperados = horariosDelDia
        .map(horario => `${horario.startTime}–${horario.endTime}`)
        .join(', ');
      advertencias.push({
        severidad: 'ROJA',
        fila,
        materia,
        grupo: grupo.code || 'Sin grupo',
        tipo,
        mensaje: `la hora ${horaImportada} está fuera del horario oficial (${horariosEsperados}).`
      });
    }

    return advertencias;
  }

  private _diaSemanaDeFecha(fechaIso: string): number {
    if (!fechaIso) return -1;
    const [anio, mes, dia] = fechaIso.split('-').map(Number);
    if (!anio || !mes || !dia) return -1;
    return new Date(Date.UTC(anio, mes - 1, dia)).getUTCDay();
  }

  private _diaSemanaCodigo(valor: string): number {
    const dia = this._normalizar(valor).replace(/[^a-z0-9]/g, '');
    const dias: Record<string, number> = {
      domingo: 0, dom: 0, su: 0, sun: 0,
      lunes: 1, lun: 1, lu: 1, monday: 1, mo: 1,
      martes: 2, mar: 2, ma: 2, tuesday: 2, tu: 2,
      miercoles: 3, mie: 3, mi: 3, wednesday: 3, we: 3,
      jueves: 4, jue: 4, ju: 4, thursday: 4, th: 4,
      viernes: 5, vie: 5, vi: 5, friday: 5, fr: 5,
      sabado: 6, sab: 6, sa: 6, saturday: 6
    };
    return dias[dia] ?? -1;
  }

  private _horaAMinutos(valor: string): number | null {
    const coincidencia = String(valor || '').match(/(\d{1,2}):(\d{2})/);
    if (!coincidencia) return null;
    const horas = Number(coincidencia[1]);
    const minutos = Number(coincidencia[2]);
    return horas >= 0 && horas <= 23 && minutos >= 0 && minutos <= 59 ? horas * 60 + minutos : null;
  }

  private _establecerHorarioFormulario(grupo: GroupItem | null, horarioExistente?: string): void {
    const rangoExistente = String(horarioExistente || '').match(/(\d{1,2}:\d{2})\s*[-–—]\s*(\d{1,2}:\d{2})/);
    if (rangoExistente) {
      this.formHoraInicio = this._normalizarHoraFormulario(rangoExistente[1]);
      this.formHoraFin = this._normalizarHoraFormulario(rangoExistente[2]);
      return;
    }

    const horarioHabitual = grupo?.schedules?.[0];
    this.formHoraInicio = this._normalizarHoraFormulario(horarioHabitual?.startTime || '08:15');
    this.formHoraFin = this.modoSoloSegundaInstancia()
      ? this._sumarMinutosHora(this.formHoraInicio, 90)
      : this._normalizarHoraFormulario(horarioHabitual?.endTime || '09:45');
  }

  private _sumarMinutosHora(hora: string, minutosAgregar: number): string {
    const coincidencia = String(hora || '').trim().match(/^(\d{1,2}):(\d{2})$/);
    if (!coincidencia) return '09:45';
    const totalMin = (Number(coincidencia[1]) * 60 + Number(coincidencia[2]) + minutosAgregar) % (24 * 60);
    const hh = String(Math.floor(totalMin / 60)).padStart(2, '0');
    const mm = String(totalMin % 60).padStart(2, '0');
    return `${hh}:${mm}`;
  }

  private _normalizarHoraFormulario(valor: string): string {
    const coincidencia = String(valor || '').match(/(\d{1,2}):(\d{2})/);
    if (!coincidencia) return valor || '';
    return `${coincidencia[1].padStart(2, '0')}:${coincidencia[2]}`;
  }

  private _nombreDiaSemana(dia: number): string {
    return ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'][dia] || 'día no identificado';
  }

  private _nombreDiaDeFecha(fechaIso: string): string {
    const dia = this._diaSemanaDeFecha(fechaIso);
    return ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'][dia] || 'Por definir';
  }

  private _formatearFechaCorta(fechaIso: string): string {
    const partes = fechaIso.split('-');
    return partes.length === 3 ? `${partes[2]}/${partes[1]}/${partes[0]}` : fechaIso;
  }

  private _normalizarTipoParcial(valor: string): RolExamenItem['tipo'] | null {
    const normalizado = this._normalizar(valor);
    if (normalizado === '1er parcial' || normalizado === 'primer parcial') return '1er Parcial';
    if (normalizado === '2do parcial' || normalizado === 'segundo parcial') return '2do Parcial';
    if (normalizado === 'final' || normalizado === 'examen final') return 'Final';
    if (normalizado === '2da instancia' || normalizado === 'segunda instancia') return '2da Instancia';
    return null;
  }

  private _normalizarModalidad(valor: string): RolExamenCreateRequest['modalidad'] {
    const normalizado = this._normalizar(valor).replace(/\s+/g, '_');
    if (normalizado === 'virtual') return 'VIRTUAL';
    if (normalizado === 'presencial_cartilla' || normalizado === 'con_cartilla') return 'PRESENCIAL_CARTILLA';
    if (normalizado === 'presencial_sin_cartilla' || normalizado === 'sin_cartilla' || normalizado === 'presencial') return 'PRESENCIAL_SIN_CARTILLA';
    return 'PRESENCIAL_CARTILLA';
  }

  private _claveVersion(groupId: string, tipo: RolExamenItem['tipo']): string {
    return `${groupId}|${tipo}`;
  }

  private _siguienteVersionLocal(groupId: string, tipo: RolExamenItem['tipo']): number {
    return this.examenes()
      .filter(item => this._claveVersion(item.seaGroupId, item.tipo) === this._claveVersion(groupId, tipo))
      .reduce((max, item) => Math.max(max, item.version || 1), 0) + 1;
  }

  private _crearRolId(groupId: string, tipo: RolExamenItem['tipo'], fecha: string, version = 1): string {
    const tipoCodigo = tipo === '1er Parcial' ? '1P'
      : tipo === '2do Parcial' ? '2P'
      : tipo === 'Final' ? 'FIN'
      : '2I';
    const base = `ROL-${groupId}-${tipoCodigo}-${fecha}`;
    return version <= 1 ? base : `${base}-V${version}`;
  }

  private _nombreDocenteOficial(grupo: GroupItem): string {
    return grupo.teacherName?.trim() || '';
  }

  private _mensajeError(error: any, fallback: string): string {
    return error?.error?.error || error?.error?.message || error?.message || fallback;
  }

  private _mostrarToast(msg: string): void {
    this.toastMessage.set(msg);
    setTimeout(() => this.toastMessage.set(null), 3500);
  }
}
