import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, OnChanges, Output, SimpleChanges, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { forkJoin } from 'rxjs';
import {
  EstudianteReprogramable,
  ReprogramacionProgramada,
  ReprogramacionProgramadaRequest,
  RolExamenService
} from '../../../core/services/rol-examen.service';

@Component({
  selector: 'app-agendar-reprogramacion-modal',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    @if (visible) {
      <div class="fixed inset-0 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-fade-in">
        <div class="bg-card border border-amber-300 rounded-2xl max-w-4xl w-full max-h-[90vh] shadow-2xl overflow-hidden flex flex-col">
          <!-- Header -->
          <div class="p-5 border-b border-border bg-amber-500/5 flex items-start justify-between gap-4 shrink-0">
            <div class="flex items-center gap-3">
              <div class="h-10 w-10 rounded-xl bg-amber-100 text-amber-800 border border-amber-300 flex items-center justify-center">
                <i class="pi pi-calendar-clock text-lg"></i>
              </div>
              <div>
                <h3 class="text-sm font-black text-foreground">Programar Examen Reprogramado</h3>
                <p class="text-xs text-muted-foreground">
                  {{ materiaCodigo }} · {{ materiaNombre }} · Grupo {{ grupo }} · {{ tipoParcial }}
                  @if (fechaOriginal) {
                    <span class="font-mono"> · Original: {{ fechaOriginal }}</span>
                  }
                </p>
              </div>
            </div>
            <button type="button" (click)="cerrar()" class="text-muted-foreground hover:text-foreground cursor-pointer">
              <i class="pi pi-times"></i>
            </button>
          </div>

          <!-- Body -->
          <div class="p-5 overflow-y-auto space-y-5">
            @if (errorMensaje()) {
              <div class="rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs font-bold text-rose-800 flex items-center gap-2">
                <i class="pi pi-exclamation-triangle"></i>
                <span>{{ errorMensaje() }}</span>
              </div>
            }

            @if (cargando()) {
              <div class="py-10 text-center text-xs font-bold text-muted-foreground">
                <i class="pi pi-spinner pi-spin text-amber-600 mr-2"></i>Cargando agendas y nómina del grupo...
              </div>
            } @else {
              <!-- Agendas registradas -->
              @if (agendas().length > 0) {
                <div class="space-y-2">
                  <div class="text-[11px] font-black uppercase tracking-wide text-muted-foreground">
                    Convocatorias Reprogramadas Registradas ({{ agendas().length }})
                  </div>
                  <div class="grid gap-2.5">
                    @for (ag of agendas(); track ag.id) {
                      <div class="rounded-xl border border-border bg-muted/20 p-3 flex flex-col gap-2">
                        <div class="flex flex-wrap items-center justify-between gap-2">
                          <div class="flex flex-wrap items-center gap-2 text-xs">
                            <span class="px-2 py-0.5 rounded-full text-[10px] font-black uppercase"
                                  [class.bg-amber-100]="ag.estado === 'PROGRAMADO'"
                                  [class.text-amber-900]="ag.estado === 'PROGRAMADO'"
                                  [class.bg-indigo-100]="ag.estado === 'GENERADO'"
                                  [class.text-indigo-800]="ag.estado === 'GENERADO'"
                                  [class.bg-emerald-100]="ag.estado === 'CALIFICADO'"
                                  [class.text-emerald-800]="ag.estado === 'CALIFICADO'">
                              {{ ag.estado }}
                            </span>
                            <span class="font-black text-foreground">
                              <i class="pi pi-calendar text-[10px] text-primary mr-1"></i>{{ ag.fechaReprogramada }}
                            </span>
                            <span class="font-mono font-bold text-foreground">
                              <i class="pi pi-clock text-[10px] text-muted-foreground mr-1"></i>{{ ag.horario }}
                            </span>
                            @if (ag.aula) {
                              <span class="text-[11px] text-muted-foreground">· Aula {{ ag.aula }}</span>
                            }
                            <span class="text-[10px] text-muted-foreground font-mono">· Por: {{ ag.programadoPor }}</span>
                          </div>
                          @if (puedeEditarAgenda && ag.estado === 'PROGRAMADO') {
                            <div class="flex items-center gap-1.5">
                              <button
                                type="button"
                                (click)="cargarParaEditar(ag)"
                                class="px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-[10px] font-bold cursor-pointer">
                                <i class="pi pi-pencil text-[9px] mr-1"></i>Editar
                              </button>
                              @if (puedeEditarFechaHora) {
                                <button
                                  type="button"
                                  (click)="cancelarAgenda(ag)"
                                  [disabled]="guardando()"
                                  class="px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[10px] font-bold cursor-pointer disabled:opacity-50">
                                  <i class="pi pi-trash text-[9px] mr-1"></i>Cancelar
                                </button>
                              }
                            </div>
                          }
                        </div>
                            @if (ag.observacion) {
                              <div class="text-[11px] text-muted-foreground italic">{{ ag.observacion }}</div>
                            }
                            <div class="flex flex-wrap gap-1.5">
                              @for (est of ag.estudiantes; track est.codigoEstudiante) {
                                <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-border bg-background text-[10px] font-medium"
                                      [title]="est.motivo || ''">
                                  <span class="font-mono font-bold text-primary">{{ est.codigoEstudiante }}</span>
                                  <span>{{ est.nombreCompleto || est.codigoEstudiante }}</span>
                                  @if (est.motivo) {
                                    <span class="text-[9px] text-muted-foreground italic">· {{ est.motivo }}</span>
                                  }
                                  <span class="text-[9px] font-black uppercase text-muted-foreground">({{ est.estadoIndividual }})</span>
                                </span>
                              }
                            </div>
                      </div>
                    }
                  </div>
                </div>
              }

              <!-- Formulario para crear / editar -->
              @if (puedeEditarAgenda) {
                <div class="rounded-2xl border border-amber-300/80 bg-amber-50/30 p-4 space-y-4">
                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 class="text-xs font-black uppercase tracking-wide text-amber-950">
                        {{ editandoId() ? 'Editando Convocatoria #' + editandoId() : 'Nueva Convocatoria Reprogramada' }}
                      </h4>
                      @if (editandoId()) {
                        <p class="text-[10px] text-amber-900/80">
                          {{ puedeEditarFechaHora
                              ? 'Podés modificar fecha, horario, observaciones y estudiantes mientras Evaluaciones aún no haya procesado el examen.'
                              : 'Fecha y horario bloqueados tras el registro (solo modificables por el Administrador). Podés seguir quitando o agregando estudiantes mientras Evaluaciones no procese el examen.' }}
                        </p>
                      }
                    </div>
                    @if (editandoId()) {
                      <button type="button" (click)="limpiarFormulario()" class="px-2.5 py-1 rounded-lg bg-white hover:bg-amber-100 border border-amber-300 text-[11px] font-bold text-amber-900 cursor-pointer">
                        + Nueva convocatoria adicional
                      </button>
                    }
                  </div>

                  <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                    <div>
                      <label class="block text-[10px] font-black uppercase text-muted-foreground mb-1">
                        Fecha Reprogramada *
                        @if (editandoId() && !puedeEditarFechaHora) {
                          <span class="ml-1 text-[9px] text-amber-700">(Bloqueada)</span>
                        }
                      </label>
                      <input
                        type="date"
                        [min]="fechaMinima()"
                        [ngModel]="fechaForm()"
                        (ngModelChange)="fechaForm.set($event)"
                        [disabled]="editandoId() !== null && !puedeEditarFechaHora"
                        class="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs font-bold disabled:opacity-60 disabled:cursor-not-allowed" />
                    </div>
                    <div>
                      <label class="block text-[10px] font-black uppercase text-muted-foreground mb-1">Hora Inicio *</label>
                      <input
                        type="time"
                        [ngModel]="horaInicioForm()"
                        (ngModelChange)="horaInicioForm.set($event)"
                        [disabled]="editandoId() !== null && !puedeEditarFechaHora"
                        class="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs font-bold font-mono disabled:opacity-60 disabled:cursor-not-allowed" />
                    </div>
                    <div>
                      <label class="block text-[10px] font-black uppercase text-muted-foreground mb-1">Hora Fin *</label>
                      <input
                        type="time"
                        [ngModel]="horaFinForm()"
                        (ngModelChange)="horaFinForm.set($event)"
                        [disabled]="editandoId() !== null && !puedeEditarFechaHora"
                        class="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs font-bold font-mono disabled:opacity-60 disabled:cursor-not-allowed" />
                    </div>
                  </div>

                  <div class="text-xs">
                    <label class="block text-[10px] font-black uppercase text-muted-foreground mb-1">Observación general (Opcional)</label>
                    <input
                      type="text"
                      maxlength="500"
                      placeholder="Ej. Reprogramación autorizada por Dirección de Carrera"
                      [ngModel]="observacionForm()"
                      (ngModelChange)="observacionForm.set($event)"
                      class="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs" />
                  </div>

                  <!-- Selección nominal de estudiantes -->
                  <div class="space-y-2">
                    <div class="flex flex-wrap items-center justify-between gap-2">
                      <span class="text-[11px] font-black uppercase tracking-wide text-foreground">
                        Estudiantes Habilitados para Rendir ({{ seleccionados().size }} seleccionados)
                      </span>
                      <div class="flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          placeholder="Buscar estudiante o código..."
                          [ngModel]="busquedaEstudiante()"
                          (ngModelChange)="busquedaEstudiante.set($event)"
                          class="rounded-lg border border-border bg-background px-2.5 py-1 text-[11px] w-52" />
                        <button
                          type="button"
                          (click)="seleccionarAusentesYSinNota()"
                          class="px-2.5 py-1 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300 text-[10px] font-black cursor-pointer">
                          Seleccionar Ausentes / Sin Nota
                        </button>
                        <button
                          type="button"
                          (click)="limpiarSeleccionEstudiantes()"
                          class="px-2.5 py-1 rounded-lg bg-muted hover:bg-border text-[10px] font-bold text-muted-foreground cursor-pointer">
                          Limpiar
                        </button>
                      </div>
                    </div>
                    @if (totalYaReprogramados() > 0) {
                      <label class="inline-flex items-center gap-1.5 text-[11px] font-bold text-muted-foreground cursor-pointer select-none">
                        <input
                          type="checkbox"
                          [ngModel]="mostrarYaReprogramados()"
                          (ngModelChange)="mostrarYaReprogramados.set($event)"
                          class="rounded border-border text-primary focus:ring-primary cursor-pointer" />
                        <span>Mostrar estudiantes ya reprogramados previamente ({{ totalYaReprogramados() }})</span>
                      </label>
                    }

                    <div class="rounded-xl border border-border bg-background max-h-60 overflow-y-auto divide-y divide-border text-xs">
                      @if (estudiantesFiltrados().length === 0) {
                        <div class="p-4 text-center text-muted-foreground">No se encontraron estudiantes en la nómina.</div>
                      } @else {
                        @for (est of estudiantesFiltrados(); track est.codigoEstudiante) {
                          <div class="p-2.5 flex flex-wrap items-center justify-between gap-2 hover:bg-muted/20">
                            <label class="flex items-center gap-2.5 cursor-pointer flex-1 min-w-[220px]">
                              <input
                                type="checkbox"
                                [checked]="seleccionados().has(est.codigoEstudiante)"
                                (change)="toggleEstudiante(est.codigoEstudiante)"
                                class="rounded border-border text-primary focus:ring-primary cursor-pointer" />
                              <span class="font-mono font-bold text-primary">{{ est.codigoEstudiante }}</span>
                              <span class="font-medium text-foreground truncate">{{ est.nombreCompleto }}</span>
                            </label>
                            <div class="flex flex-wrap items-center gap-1.5">
                              @if (est.yaAgendado) {
                                <span class="px-1.5 py-0.5 rounded bg-sky-100 text-sky-800 border border-sky-200 text-[9px] font-black uppercase">Ya agendado</span>
                              }
                              @if (est.yaRezagado) {
                                <span class="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-300 text-[9px] font-black uppercase">Ya reprogramado</span>
                              }
                              <span class="px-2 py-0.5 rounded text-[9px] font-black uppercase"
                                    [class.bg-amber-100]="est.estadoExamen === 'AUSENTE' || est.estadoExamen === 'SIN_NOTA'"
                                    [class.text-amber-900]="est.estadoExamen === 'AUSENTE' || est.estadoExamen === 'SIN_NOTA'"
                                    [class.bg-emerald-100]="est.estadoExamen === 'APROBADO'"
                                    [class.text-emerald-800]="est.estadoExamen === 'APROBADO'"
                                    [class.bg-rose-100]="est.estadoExamen === 'REPROBADO' || est.estadoExamen === 'ANULADO'"
                                    [class.text-rose-800]="est.estadoExamen === 'REPROBADO' || est.estadoExamen === 'ANULADO'">
                                {{ est.estadoExamen }}{{ est.notaSobre100 !== null && est.notaSobre100 !== undefined ? ' (' + est.notaSobre100 + ')' : '' }}
                              </span>
                            </div>
                            @if (seleccionados().has(est.codigoEstudiante)) {
                              <input
                                type="text"
                                maxlength="255"
                                placeholder="Observación (opcional)"
                                [ngModel]="motivosPorCodigo()[est.codigoEstudiante] || ''"
                                (ngModelChange)="actualizarMotivo(est.codigoEstudiante, $event)"
                                class="w-full sm:w-56 rounded-lg border border-border bg-muted/30 px-2 py-1 text-[10px]" />
                            }
                          </div>
                        }
                      }
                    </div>
                  </div>
                </div>
              }
            }
          </div>

          <!-- Footer -->
          <div class="p-4 bg-muted/60 border-t border-border flex items-center justify-between gap-3 shrink-0">
            <span class="text-[11px] text-muted-foreground">
              Evaluaciones recibirá automáticamente esta programación en la fecha elegida.
            </span>
            <div class="flex items-center gap-2">
              <button
                type="button"
                (click)="cerrar()"
                class="px-4 py-2 rounded-xl border border-border bg-background hover:bg-muted text-xs font-bold cursor-pointer">
                Cerrar
              </button>
              @if (puedeEditarAgenda) {
                <button
                  type="button"
                  (click)="guardar()"
                  [disabled]="guardando() || cargando() || seleccionados().size === 0"
                  class="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-black cursor-pointer disabled:opacity-50 inline-flex items-center gap-1.5">
                  <i class="pi" [class.pi-spin]="guardando()" [class.pi-spinner]="guardando()" [class.pi-check]="!guardando()"></i>
                  <span>{{ guardando() ? 'Guardando...' : (editandoId() ? 'Actualizar Agenda' : 'Guardar Agenda Reprogramada') }}</span>
                </button>
              }
            </div>
          </div>
        </div>
      </div>
    }
  `
})
export class AgendarReprogramacionModalComponent implements OnChanges {
  private readonly _rolService = inject(RolExamenService);

  @Input() visible = false;
  @Input() rolExamenId = '';
  @Input() materiaCodigo = '';
  @Input() materiaNombre = '';
  @Input() grupo = '';
  @Input() tipoParcial = '';
  @Input() fechaOriginal = '';
  @Input() puedeEditarAgenda = false;
  @Input() puedeEditarFechaHora = false;

  @Output() closed = new EventEmitter<void>();
  @Output() changed = new EventEmitter<void>();

  public cargando = signal<boolean>(false);
  public guardando = signal<boolean>(false);
  public errorMensaje = signal<string | null>(null);

  public agendas = signal<ReprogramacionProgramada[]>([]);
  public estudiantes = signal<EstudianteReprogramable[]>([]);
  public editandoId = signal<number | null>(null);

  public fechaForm = signal<string>('');
  public horaInicioForm = signal<string>('08:30');
  public horaFinForm = signal<string>('10:00');
  public observacionForm = signal<string>('');
  public busquedaEstudiante = signal<string>('');
  public mostrarYaReprogramados = signal<boolean>(false);
  public seleccionados = signal<Set<string>>(new Set());
  public motivosPorCodigo = signal<Record<string, string>>({});

  public readonly totalYaReprogramados = computed<number>(() =>
    this.estudiantes().filter(e => e.yaRezagado).length
  );

  public readonly codigosEditandoActual = computed<Set<string>>(() => {
    const idEd = this.editandoId();
    if (!idEd) return new Set();
    const ag = this.agendas().find(a => a.id === idEd);
    return new Set((ag?.estudiantes || []).map(e => e.codigoEstudiante));
  });

  public readonly fechaMinima = computed<string>(() => {
    const hoy = this.hoyLocalIso();
    if (this.fechaOriginal && this.fechaOriginal > hoy) {
      return this.fechaOriginal;
    }
    return hoy;
  });

  public readonly estudiantesFiltrados = computed<EstudianteReprogramable[]>(() => {
    const q = this.busquedaEstudiante().trim().toLowerCase();
    const mostrarReprog = this.mostrarYaReprogramados();
    const actualesEditando = this.codigosEditandoActual();
    let list = this.estudiantes();
    if (!mostrarReprog) {
      list = list.filter(e => !e.yaRezagado || actualesEditando.has(e.codigoEstudiante));
    }
    if (!q) return list;
    return list.filter(e =>
      e.codigoEstudiante.toLowerCase().includes(q)
      || (e.nombreCompleto || '').toLowerCase().includes(q)
    );
  });

  ngOnChanges(changes: SimpleChanges): void {
    if ((changes['visible'] || changes['rolExamenId']) && this.visible && this.rolExamenId) {
      this.limpiarFormulario();
      this.cargarDatos();
    }
  }

  public cargarDatos(): void {
    this.cargando.set(true);
    this.errorMensaje.set(null);
    forkJoin({
      agendas: this._rolService.listarReprogramaciones(this.rolExamenId),
      estudiantes: this._rolService.listarEstudiantesReprogramables(this.rolExamenId)
    }).subscribe({
      next: ({ agendas, estudiantes }) => {
        const listaAgendas = agendas || [];
        this.agendas.set(listaAgendas);
        this.estudiantes.set(estudiantes || []);
        this.cargando.set(false);
        if (this.puedeEditarAgenda) {
          const editable = listaAgendas.find((a: ReprogramacionProgramada) => a.estado === 'PROGRAMADO');
          if (editable) {
            this.cargarParaEditar(editable);
          }
        }
      },
      error: err => {
        this.cargando.set(false);
        this.errorMensaje.set(err?.error?.message || 'No se pudo cargar la información de reprogramación.');
      }
    });
  }

  public toggleEstudiante(codigo: string): void {
    const next = new Set(this.seleccionados());
    if (next.has(codigo)) next.delete(codigo);
    else next.add(codigo);
    this.seleccionados.set(next);
  }

  public seleccionarAusentesYSinNota(): void {
    const next = new Set<string>();
    const actualesEditando = this.codigosEditandoActual();
    for (const est of this.estudiantes()) {
      const elegibleEstado = est.estadoExamen === 'AUSENTE' || est.estadoExamen === 'SIN_NOTA';
      const yaProcesadoAntes = est.yaRezagado || (est.yaAgendado && !actualesEditando.has(est.codigoEstudiante));
      if (elegibleEstado && !yaProcesadoAntes) {
        next.add(est.codigoEstudiante);
      }
    }
    this.seleccionados.set(next);
  }

  public limpiarSeleccionEstudiantes(): void {
    this.seleccionados.set(new Set());
  }

  public actualizarMotivo(codigo: string, motivo: string): void {
    this.motivosPorCodigo.update(prev => ({ ...prev, [codigo]: motivo }));
  }

  public cargarParaEditar(ag: ReprogramacionProgramada): void {
    this.editandoId.set(ag.id);
    this.fechaForm.set(ag.fechaReprogramada || this.fechaMinima());
    const partes = (ag.horario || '').split('-').map(s => s.trim());
    this.horaInicioForm.set(partes[0] || '08:30');
    this.horaFinForm.set(partes[1] || '10:00');
    this.observacionForm.set(ag.observacion || '');
    const set = new Set<string>();
    const motivos: Record<string, string> = {};
    for (const est of ag.estudiantes || []) {
      set.add(est.codigoEstudiante);
      if (est.motivo) motivos[est.codigoEstudiante] = est.motivo;
    }
    this.seleccionados.set(set);
    this.motivosPorCodigo.set(motivos);
    this.errorMensaje.set(null);
  }

  public limpiarFormulario(): void {
    this.editandoId.set(null);
    this.fechaForm.set(this.fechaMinima());
    this.horaInicioForm.set('08:30');
    this.horaFinForm.set('10:00');
    this.observacionForm.set('');
    this.busquedaEstudiante.set('');
    this.mostrarYaReprogramados.set(false);
    this.seleccionados.set(new Set());
    this.motivosPorCodigo.set({});
    this.errorMensaje.set(null);
  }

  public guardar(): void {
    const fecha = this.fechaForm().trim();
    const hIni = this.horaInicioForm().trim();
    const hFin = this.horaFinForm().trim();
    if (!fecha || !hIni || !hFin) {
      this.errorMensaje.set('Debe completar la fecha y el rango horario.');
      return;
    }
    if (hFin <= hIni) {
      this.errorMensaje.set('La hora de fin debe ser posterior a la hora de inicio.');
      return;
    }
    const codigos = Array.from(this.seleccionados());
    if (codigos.length === 0) {
      this.errorMensaje.set('Seleccione al menos un estudiante para programar el examen.');
      return;
    }
    const estMap = new Map(this.estudiantes().map(e => [e.codigoEstudiante, e]));
    const payload: ReprogramacionProgramadaRequest = {
      fechaReprogramada: fecha,
      horario: `${hIni} - ${hFin}`,
      observacion: this.observacionForm().trim() || undefined,
      estudiantes: codigos.map(codigo => ({
        codigoEstudiante: codigo,
        nombreCompleto: estMap.get(codigo)?.nombreCompleto,
        motivo: this.motivosPorCodigo()[codigo]?.trim() || undefined
      }))
    };

    this.guardando.set(true);
    this.errorMensaje.set(null);
    const idEdicion = this.editandoId();
    const obs$ = idEdicion
      ? this._rolService.actualizarReprogramacion(this.rolExamenId, idEdicion, payload)
      : this._rolService.programarReprogramacion(this.rolExamenId, payload);

    obs$.subscribe({
      next: () => {
        this.guardando.set(false);
        this.limpiarFormulario();
        this.cargarDatos();
        this.changed.emit();
      },
      error: err => {
        this.guardando.set(false);
        this.errorMensaje.set(err?.error?.message || 'No se pudo guardar la programación.');
      }
    });
  }

  public cancelarAgenda(ag: ReprogramacionProgramada): void {
    if (!confirm(`¿Cancelar la convocatoria del ${ag.fechaReprogramada} (${ag.horario})?`)) {
      return;
    }
    this.guardando.set(true);
    this.errorMensaje.set(null);
    this._rolService.cancelarReprogramacion(this.rolExamenId, ag.id).subscribe({
      next: () => {
        this.guardando.set(false);
        if (this.editandoId() === ag.id) {
          this.limpiarFormulario();
        }
        this.cargarDatos();
        this.changed.emit();
      },
      error: err => {
        this.guardando.set(false);
        this.errorMensaje.set(err?.error?.message || 'No se pudo cancelar la convocatoria.');
      }
    });
  }

  public cerrar(): void {
    this.closed.emit();
  }

  private hoyLocalIso(): string {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }
}
