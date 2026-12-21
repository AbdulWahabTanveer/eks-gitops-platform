{{- define "cp.name" -}}course-platform{{- end -}}

{{- define "cp.fullname" -}}
{{- if contains (include "cp.name" .) .Release.Name -}}{{ .Release.Name | trunc 50 | trimSuffix "-" }}{{- else -}}{{ printf "%s-%s" .Release.Name (include "cp.name" .) | trunc 50 | trimSuffix "-" }}{{- end -}}
{{- end -}}

{{- define "cp.tag" -}}{{ .Values.image.tag | default .Chart.AppVersion }}{{- end -}}

{{- define "cp.labels" -}}
helm.sh/chart: {{ printf "%s-%s" .Chart.Name .Chart.Version }}
app.kubernetes.io/part-of: {{ include "cp.name" . }}
app.kubernetes.io/instance: {{ .Release.Name }}
app.kubernetes.io/managed-by: {{ .Release.Service }}
app.kubernetes.io/version: {{ include "cp.tag" . | quote }}
platform.demo/environment: {{ .Values.environment }}
{{- end -}}

{{/* Selector labels for one component: api, web, postgres or migrate. */}}
{{- define "cp.selector" -}}
app.kubernetes.io/name: {{ include "cp.name" .root }}
app.kubernetes.io/instance: {{ .root.Release.Name }}
app.kubernetes.io/component: {{ .component }}
{{- end -}}

{{- define "cp.securityContext" -}}
allowPrivilegeEscalation: false
readOnlyRootFilesystem: true
runAsNonRoot: true
capabilities: { drop: [ALL] }
seccompProfile: { type: RuntimeDefault }
{{- end -}}

{{- define "cp.spread" -}}
{{- if .root.Values.spread.enabled }}
topologySpreadConstraints:
  - maxSkew: 1
    topologyKey: topology.kubernetes.io/zone
    whenUnsatisfiable: ScheduleAnyway
    labelSelector:
      matchLabels: {{- include "cp.selector" . | nindent 8 }}
  - maxSkew: 1
    topologyKey: kubernetes.io/hostname
    whenUnsatisfiable: ScheduleAnyway
    labelSelector:
      matchLabels: {{- include "cp.selector" . | nindent 8 }}
{{- end }}
{{- end -}}

{{/* Environment shared by every container that runs the API image. */}}
{{- define "cp.apiEnv" -}}
- name: APP_ENV
  value: {{ .Values.environment | quote }}
- name: APP_VERSION
  value: {{ include "cp.tag" . | quote }}
- name: CLUSTER_NAME
  value: {{ .Values.clusterName | quote }}
- name: PGSSLMODE
  value: {{ .Values.database.sslmode | quote }}
- name: POD_NAME
  valueFrom: { fieldRef: { fieldPath: metadata.name } }
- name: NODE_NAME
  valueFrom: { fieldRef: { fieldPath: spec.nodeName } }
{{- end -}}
