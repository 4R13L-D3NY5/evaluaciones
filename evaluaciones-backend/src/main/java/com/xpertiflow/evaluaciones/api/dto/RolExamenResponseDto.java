package com.xpertiflow.evaluaciones.api.dto;

import com.xpertiflow.evaluaciones.domain.enums.EstadoFlujo;
import com.xpertiflow.evaluaciones.domain.enums.ModalidadExamen;
import com.xpertiflow.evaluaciones.domain.enums.TipoParcial;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalDate;
import java.time.LocalDateTime;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class RolExamenResponseDto {

    private String id;
    private String seaGroupId;
    private String seaSyllabusCourseId;
    private String sedeCodigo;
    private String sedeNombre;
    private String carreraCodigo;
    private String carreraNombre;
    private String materiaCodigo;
    private String materiaNombre;
    private Integer semestre;
    private String grupo;
    private String tipoClase;
    private String docenteNombre;
    private String docenteCi;
    private TipoParcial tipoParcial;
    private Integer version;
    private ModalidadExamen modalidad;
    private EstadoFlujo estadoFlujo;
    private Integer semana;
    private String dia;
    private LocalDate fecha;
    private String fechaDisplay;
    private String horario;
    private String aula;
    private String campus;
    private Integer estudiantesInscritosCount;
    private Integer variantesGeneradasCount;
    private boolean bancoPreguntasCargado;
    private boolean requiereVerificacion;
    private String estadoVerificacion;
    private String origenBancoSegundaInstancia;
    private boolean puedeAutoHeredarFinal;
    private Integer cantidadDevoluciones;
    private String verificadoPor;
    private LocalDateTime fechaVerificacion;
    private String hashEncriptacion;
    private LocalDateTime fechaValidacion;
    private LocalDateTime fechaGeneracion;
    private LocalDateTime creadoEn;
    private LocalDateTime actualizadoEn;
    private Boolean sincronizadoSea;
    private LocalDateTime fechaSincronizacionSea;
    private String sincronizadoSeaPor;
    private String sincronizacionSeaResultado;
    private Boolean fueRestablecido;
    private String estadoPrevioRestablecimiento;
    private String motivoRestablecimiento;
    private LocalDateTime fechaRestablecimiento;
    private String snapshotEntregaEstudiantesJson;
    private String conciliacionDevolucionJson;
    private Integer cantidadRezagados;
    private boolean tieneRezagados;
    private Integer cantidadReprogramadosAgendados;
    private LocalDate proximaFechaReprogramada;
    private String proximoHorarioReprogramado;
    private java.util.List<ReprogramacionProgramadaDto> reprogramacionesAgendadas;
}
