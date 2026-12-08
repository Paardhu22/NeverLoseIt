import json, math, heapq
from pathlib import Path
out=Path(__file__).resolve().parent
brands=[['SPAR','Miniso','Westside','Lifestyle','H&M','Zara','Starbucks','The Body Shop','Nykaa','Hamleys','Accessorize','Aldo','Skechers','Bata','Chai Point'],['Croma','Samsung','Imagine','Reliance Digital','Decathlon','Puma','Nike','Adidas','Reebok','Woodland','Fossil','Casio','JBL','OnePlus','Boat'],['Louis Philippe','Rare Rabbit','Allen Solly','Van Heusen','Peter England','Levi’s','Biba','W','Fabindia','Manyavar','Soch','Global Desi','Raymond','U.S. Polo Assn.','Jack & Jones']]
widths=[12,12,13,12,13,14,12,13,12,13,12,14,18,22,22]
xs=[7,21,35,49,63,79]*2+[16,43,72]
floors=[]; nodes={}; edges={}; doors={}
def node(f,x,z):
    key=f'{f}:{x:g}:{z:g}';nodes[key]={'id':key,'floorId':f,'position':{'x':x,'z':z}};return key
def edge(a,b,kind='walk',cost=None):
    if a==b:return
    p,q=nodes[a]['position'],nodes[b]['position']; edges[tuple(sorted((a,b))) ]={'from':a,'to':b,'kind':kind,'cost':cost if cost is not None else math.hypot(p['x']-q['x'],p['z']-q['z'])}
for i in range(4):
    f=f'f{i+1}'; stores=[]
    if i<3:
        for j,name in enumerate(brands[i]):
            z=9 if j<6 else 55 if j<12 else 38
            d=12+(j%2)*2 if j<12 else 10
            ident='rare-rabbit' if name=='Rare Rabbit' else f'{f}-store-{j+1:02}'
            stores.append({'id':ident,'name':name,'floorId':f,'center':{'x':xs[j],'z':z},'width':widths[j],'depth':d})
    else:
        for j,(name,x,z,w,d) in enumerate([('Lexus Cinemas',23,12,40,20),('Fun City',67,12,40,20),('Food Court',45,55,80,14)]):
            stores.append({'id':['lexus-cinemas','fun-city','food-court'][j],'name':name,'floorId':f,'center':{'x':x,'z':z},'width':w,'depth':d})
    cps=[{'id':f'{f}-cp{j+1}','name':f'Checkpoint {j+1}','floorId':f,'position':{'x':x,'z':z}} for j,(x,z) in enumerate([(25,30),(50,30),(86,47)])]
    cs=[]
    for kind,x,z in [('lift',4,24),('escalator',86,47)]:
        cs.append({'id':f'{f}-{kind}','kind':kind,'floorId':f,'position':{'x':x,'z':z},'connectsTo':[f'f{k+1}-{kind}' for k in range(4) if abs(k-i)==1]})
    floors.append({'id':f,'label':f'Floor {i+1}','level':i+1,'width':90,'depth':65,'stores':stores,'checkpoints':cps,'connectors':cs})
    columns=sorted(set([4,28,58,86,25,50]+[s['center']['x'] for s in stores]))
    for z in [24,30,47]:
        for a,b in zip(columns,columns[1:]):edge(node(f,a,z),node(f,b,z))
    for x in columns:edge(node(f,x,24),node(f,x,30))
    for x in [4,28,58,86]:edge(node(f,x,30),node(f,x,47))
    for s in stores:
        x,z=s['center']['x'],s['center']['z']; d=s['depth']; entrance=z+d/2 if z<24 else z-d/2
        target=24 if z<24 else 47 if z>47 else 30
        a=node(f,x,entrance);edge(a,node(f,x,target));doors[s['id']]=a
    for c in cps+cs:
        p=c['position'];doors[c['id']]=node(f,p['x'],p['z'])
for i in range(1,4):
    for kind in ['lift','escalator']:edge(doors[f'f{i}-{kind}'],doors[f'f{i+1}-{kind}'],kind,12 if kind=='lift' else 16)
mall={'id':'lexus','name':'Lexus Mall','floors':floors}
graph={'coordinateSystem':'floor-local metres; X right, Z down; bounds [0,width] × [0,depth]; Y reserved for renderer','edgesBidirectional':True,'costNote':'Illustrative equivalent metres for vertical travel, not measured time.','nodes':list(nodes.values()),'edges':list(edges.values()),'entityNodes':doors}
# verify no overlapping store interiors and no walking edge crosses a store interior
for floor in floors:
    ss=floor['stores']
    for j,a in enumerate(ss):
        for b in ss[j+1:]:
            assert abs(a['center']['x']-b['center']['x']) >= (a['width']+b['width'])/2 or abs(a['center']['z']-b['center']['z']) >= (a['depth']+b['depth'])/2,(a,b)
    for e in edges.values():
        a,b=nodes[e['from']],nodes[e['to']]
        if e['kind']!='walk' or a['floorId']!=floor['id']:continue
        p,q=a['position'],b['position']
        for s in ss:
            for k in range(1,100):
                x=p['x']+(q['x']-p['x'])*k/100;z=p['z']+(q['z']-p['z'])*k/100
                assert not (abs(x-s['center']['x'])<s['width']/2 and abs(z-s['center']['z'])<s['depth']/2),(e,s)
adj={n:[] for n in nodes}
for e in edges.values():
    a,b=e['from'],e['to'];adj[a].append((b,e['cost']));adj[b].append((a,e['cost']))
start,end=doors['rare-rabbit'],doors['f2-cp1']; heap=[(0,start,[])];seen=set()
while heap:
    cost,n,path=heapq.heappop(heap)
    if n in seen:continue
    seen.add(n);path=path+[n]
    if n==end:break
    for m,w in adj[n]:heapq.heappush(heap,(cost+w,m,path))
assert n==end
segments=[]
for n in path:
    v=nodes[n]
    if not segments or segments[-1]['floorId']!=v['floorId']:segments.append({'floorId':v['floorId'],'points':[]})
    segments[-1]['points'].append(v['position'])
route={'checkpointId':'f2-cp1','segments':segments}
# connectivity
seen={start};queue=[start]
for a in queue:
    for b,_ in adj[a]:
        if b not in seen:seen.add(b);queue.append(b)
assert len(seen)==len(nodes)
for name,data in [('lexus-mall.json',mall),('lexus-navigation.json',graph),('demo-route.json',route)]: (out/name).write_text(json.dumps(data,indent=2,ensure_ascii=False)+'\n')
print(f'{sum(len(f["stores"]) for f in floors)} stores/venues, {sum(len(f["checkpoints"]) for f in floors)} checkpoints, {len(nodes)} connected nodes, {len(edges)} edges; example route {cost:g} equivalent metres')
