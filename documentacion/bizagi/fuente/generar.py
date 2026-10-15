# Genera un diagrama BPMN 2.0 (importable en Bizagi Modeler) por cada módulo de GIRL FIT.
# Estructura: el usuario entra al módulo -> el sistema verifica su permiso -> "¿Qué acción realiza?" ->
# una rama por acción (pasos en carriles) -> fin. Las posiciones (BPMN DI) van calculadas.
import os, sys
from xml.sax.saxutils import escape as _escape
escape = lambda t: _escape(t, {'"': '&quot;'})  # también comillas: van dentro de atributos
sys.path.insert(0, os.path.dirname(__file__))
from modulos import MODULOS, CARRILES

SALIDA = sys.argv[1]
os.makedirs(SALIDA, exist_ok=True)

COL = 190          # ancho de columna
TW, TH = 130, 72   # tarea
GW = 50            # rombo
EV = 36            # evento
ROWH = 215         # alto de cada fila (una por acción) dentro de cada carril
POOL_X, POOL_Y = 40, 40
LANE_X = POOL_X + 30
X0 = LANE_X + 40

TIPO = {'U': 'userTask', 'C': 'userTask', 'P': 'userTask', 'S': 'serviceTask', 'D': 'serviceTask', 'M': 'serviceTask', 'G': 'sendTask'}

def generar(mod):
    pid = mod['archivo']
    carriles = mod['carriles']
    acciones = mod['acciones']
    nfilas = max(1, len(acciones))
    alto_carril = {c: nfilas * ROWH for c in carriles}
    top = {}
    y = POOL_Y
    for c in carriles:
        top[c] = y; y += alto_carril[c]
    pool_h = y - POOL_Y

    nodos = []   # (id, tipo, nombre, carril, cx, cy)
    flujos = []  # (id, origen, destino, nombre, puntos o None)
    cont = [0]
    def nid(p):
        cont[0] += 1; return f'{p}_{cont[0]}'
    def cy(carril, fila=None):
        if fila is None: return top[carril] + alto_carril[carril] / 2
        return top[carril] + fila * ROWH + 85
    def colx(c): return X0 + c * COL + COL / 2
    def nodo(tipo, nombre, carril, col, fila=None, dy=0):
        i = nid({'startEvent': 'Inicio', 'endEvent': 'Fin', 'exclusiveGateway': 'Compuerta'}.get(tipo, 'Tarea'))
        nodos.append((i, tipo, nombre, carril, colx(col), cy(carril, fila) + dy, fila or 0))
        return i
    def flujo(a, b, nombre='', puntos=None):
        flujos.append((nid('Flujo'), a, b, nombre, puntos))

    # Tramo común: entrar al módulo y verificar el permiso del perfil
    col = 0
    usuario = carriles[0]
    if mod.get('inicio_libre'):
        ini = nodo('startEvent', mod['inicio_libre'], usuario, col); ult = ini; col += 1
    else:
        ini = nodo('startEvent', 'Ingresa al módulo', usuario, col); col += 1
        t1 = nodo('serviceTask', 'Verifica la sesión y el permiso del perfil', 'S', col); flujo(ini, t1); col += 1
        g = nodo('exclusiveGateway', '¿Tiene permiso?', 'S', col); flujo(t1, g)
        den = nodo('endEvent', 'Redirige a su primer módulo permitido', 'S', col, dy=95); flujo(g, den, 'No')
        col += 1
        t2 = nodo('serviceTask', mod.get('carga', 'Carga la información del módulo'), 'S', col); flujo(g, t2, 'Sí'); col += 1
        ult = t2
    if len(acciones) > 1:
        split = nodo('exclusiveGateway', '¿Qué acción realiza?', usuario, col); flujo(ult, split); col += 1
    else:
        split = ult
    inicio_ramas = col

    finales = []
    uniones = set()   # rombo donde se juntan las acciones: las ramas llegan por arriba/abajo
    largo_max = 0
    for fila, (accion, pasos) in enumerate(acciones):
        c = inicio_ramas
        previo, nombre_flujo = split, (accion if len(acciones) > 1 else '')
        for paso in pasos:
            tipo = paso[0]
            if tipo == '?':   # decisión: Sí continúa, No termina en un evento de fin
                _, carril, pregunta, si_no = paso
                g = nodo('exclusiveGateway', pregunta, carril, c, fila); flujo(previo, g, nombre_flujo)
                e = nodo('endEvent', si_no, carril, c, fila, dy=70); flujo(g, e, 'No')
                previo, nombre_flujo = g, 'Sí'; c += 1
            elif tipo == 'si':  # paso opcional: solo si se cumple la condición
                _, carril, pregunta, texto = paso
                g = nodo('exclusiveGateway', pregunta, carril, c, fila); flujo(previo, g, nombre_flujo)
                t = nodo(TIPO.get(carril, 'task'), texto, carril, c + 1, fila); flujo(g, t, 'Sí')
                m = nodo('exclusiveGateway', '', carril, c + 2, fila); flujo(t, m)
                gx, gy = colx(c), cy(carril, fila)
                mx = colx(c + 2)
                flujo(g, m, 'No', [(gx, gy - GW / 2), (gx, gy - 82), (mx, gy - 82), (mx, gy - GW / 2)])
                previo, nombre_flujo = m, ''; c += 3
            else:
                carril, texto = paso
                t = nodo(TIPO.get(carril, 'task'), texto, carril, c, fila); flujo(previo, t, nombre_flujo)
                previo, nombre_flujo = t, ''; c += 1
        finales.append(previo)
        largo_max = max(largo_max, c)

    if len(acciones) > 1:
        union = nodo('exclusiveGateway', '', usuario, largo_max); [flujo(f, union) for f in finales]
        uniones.add(union)
        fin = nodo('endEvent', 'Fin', usuario, largo_max + 1); flujo(union, fin)
        ncols = largo_max + 2
    else:
        fin = nodo('endEvent', 'Fin', usuario, largo_max); flujo(finales[0], fin)
        ncols = largo_max + 1
    pool_w = (X0 - POOL_X) + ncols * COL + 40

    # ---------- XML ----------
    pos = {n[0]: n for n in nodos}
    # Separación de las líneas verticales entre carriles: cada acción (fila) baja por su propio carril de línea
    paso_linea = min(7, 34 / max(1, nfilas))
    desfase = lambda n: (n[6] - (nfilas - 1) / 2) * paso_linea
    def caja(n):
        i, tipo, _, _, x, y, _f = n
        if tipo in ('startEvent', 'endEvent'): return x - EV / 2, y - EV / 2, EV, EV
        if tipo == 'exclusiveGateway': return x - GW / 2, y - GW / 2, GW, GW
        return x - TW / 2, y - TH / 2, TW, TH
    def puntos(a, b):
        ax, ay, aw, ah = caja(pos[a]); bx, by, bw, bh = caja(pos[b])
        sx, sy = ax + aw, ay + ah / 2
        tx, ty = bx, by + bh / 2
        if pos[b][1] == 'endEvent' and abs(pos[b][4] - pos[a][4]) < 1:   # fin de rechazo, justo debajo
            return [(ax + aw / 2, ay + ah), (bx + bw / 2, by)]
        if abs(sy - ty) < 1: return [(sx, sy), (tx, ty)]
        if a == split:   # desde "¿Qué acción realiza?": sale por arriba/abajo y entra por la izquierda
            gx = ax + aw / 2
            return [(gx, ay if ty < sy else ay + ah), (gx, ty), (tx, ty)]
        if b in uniones:   # al rombo de unión: llega por arriba/abajo
            gx = bx + bw / 2
            return [(sx, sy), (gx, sy), (gx, by if sy < ty else by + bh)]
        mx = (sx + tx) / 2 + desfase(pos[a])
        return [(sx, sy), (mx, sy), (mx, ty), (tx, ty)]

    lane_ids = {c: f'Carril_{i + 1}' for i, c in enumerate(carriles)}
    salidas = {}; entradas = {}
    for f in flujos:
        salidas.setdefault(f[1], []).append(f[0]); entradas.setdefault(f[2], []).append(f[0])
    L = []
    L.append('<?xml version="1.0" encoding="UTF-8"?>')
    L.append('<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:bpmndi="http://www.omg.org/spec/BPMN/20100524/DI" '
             'xmlns:dc="http://www.omg.org/spec/DD/20100524/DC" xmlns:di="http://www.omg.org/spec/DD/20100524/DI" '
             'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" id="Def_' + pid + '" targetNamespace="http://girlfit.pe/bpmn" '
             'exporter="GIRL FIT" exporterVersion="1.0">')
    L.append(f'  <collaboration id="Colab_{pid}">')
    L.append(f'    <participant id="Pool_{pid}" name="{escape(mod["nombre"])}" processRef="Proc_{pid}" />')
    L.append('  </collaboration>')
    L.append(f'  <process id="Proc_{pid}" name="{escape(mod["nombre"])}" isExecutable="false">')
    L.append(f'    <documentation>{escape(mod["descripcion"])}</documentation>')
    L.append(f'    <laneSet id="LaneSet_{pid}">')
    for c in carriles:
        L.append(f'      <lane id="{lane_ids[c]}" name="{escape(CARRILES[c])}">')
        for n in nodos:
            if n[3] == c: L.append(f'        <flowNodeRef>{n[0]}</flowNodeRef>')
        L.append('      </lane>')
    L.append('    </laneSet>')
    for i, tipo, nombre, _, _, _, _f in nodos:
        hijos = ''.join(f'<incoming>{x}</incoming>' for x in entradas.get(i, [])) + ''.join(f'<outgoing>{x}</outgoing>' for x in salidas.get(i, []))
        L.append(f'    <{tipo} id="{i}" name="{escape(nombre)}">{hijos}</{tipo}>')
    for i, a, b, nombre, _ in flujos:
        L.append(f'    <sequenceFlow id="{i}" name="{escape(nombre)}" sourceRef="{a}" targetRef="{b}" />')
    L.append('  </process>')
    L.append(f'  <bpmndi:BPMNDiagram id="Diag_{pid}" name="{escape(mod["nombre"])}">')
    L.append(f'    <bpmndi:BPMNPlane id="Plano_{pid}" bpmnElement="Colab_{pid}">')
    L.append(f'      <bpmndi:BPMNShape id="Pool_{pid}_di" bpmnElement="Pool_{pid}" isHorizontal="true"><dc:Bounds x="{POOL_X}" y="{POOL_Y}" width="{pool_w:.0f}" height="{pool_h:.0f}" /></bpmndi:BPMNShape>')
    for c in carriles:
        L.append(f'      <bpmndi:BPMNShape id="{lane_ids[c]}_di" bpmnElement="{lane_ids[c]}" isHorizontal="true"><dc:Bounds x="{LANE_X}" y="{top[c]:.0f}" width="{pool_w - 30:.0f}" height="{alto_carril[c]:.0f}" /></bpmndi:BPMNShape>')
    for n in nodos:
        x, y, w, h = caja(n)
        extra = ' isMarkerVisible="true"' if n[1] == 'exclusiveGateway' else ''
        etiqueta = ''
        if n[1] == 'exclusiveGateway' and n[2]:   # la pregunta va encima del rombo (debajo sale el "No")
            etiqueta = f'<bpmndi:BPMNLabel><dc:Bounds x="{x + w / 2 - 80:.0f}" y="{y - 50:.0f}" width="160" height="46" /></bpmndi:BPMNLabel>'
        elif n[1] in ('startEvent', 'endEvent') and n[2]:
            etiqueta = f'<bpmndi:BPMNLabel><dc:Bounds x="{x + w / 2 - 80:.0f}" y="{y + h + 4:.0f}" width="160" height="44" /></bpmndi:BPMNLabel>'
        L.append(f'      <bpmndi:BPMNShape id="{n[0]}_di" bpmnElement="{n[0]}"{extra}><dc:Bounds x="{x:.0f}" y="{y:.0f}" width="{w:.0f}" height="{h:.0f}" />{etiqueta}</bpmndi:BPMNShape>')
    for i, a, b, nombre, pts in flujos:
        pts = pts or puntos(a, b)
        wps = ''.join(f'<di:waypoint x="{px:.0f}" y="{py:.0f}" />' for px, py in pts)
        etiqueta = ''
        if nombre:
            px, py = pts[0] if len(pts) < 3 else pts[1]
            vertical = len(pts) == 2 and abs(pts[0][0] - pts[1][0]) < 1
            ly = py + 2 if vertical else py - 18   # "No" hacia abajo: al costado de la línea
            etiqueta = f'<bpmndi:BPMNLabel><dc:Bounds x="{px + 6:.0f}" y="{ly:.0f}" width="120" height="14" /></bpmndi:BPMNLabel>'
        L.append(f'      <bpmndi:BPMNEdge id="{i}_di" bpmnElement="{i}">{wps}{etiqueta}</bpmndi:BPMNEdge>')
    L.append('    </bpmndi:BPMNPlane>')
    L.append('  </bpmndi:BPMNDiagram>')
    L.append('</definitions>')
    ruta = os.path.join(SALIDA, pid + '.bpmn')
    open(ruta, 'w', encoding='utf-8').write('\n'.join(L) + '\n')
    return ruta, len(nodos)

for m in MODULOS:
    r, n = generar(m)
    print(f'{os.path.basename(r)}: {n} elementos, {len(m["acciones"])} acciones')
