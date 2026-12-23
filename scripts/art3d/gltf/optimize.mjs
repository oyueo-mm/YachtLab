// GLB 줄이기: 보이지 않는 삼각형 단순화 + 양자화. 준비: 빈 폴더에서 npm i @gltf-transform/{core,extensions,functions} meshoptimizer
// 재질 이름이 셰이더 자리이므로 재질은 합치지 않는다.
// 사용: node optimize.mjs <입력.glb> <출력.glb> <허용 오차(0=단순화 없음)>. 양자화는 노드에 변환을 넣으므로, 코드가 노드 위치를 다시 쓰는 부품 파일에는 쓰지 않는다.
import {NodeIO,PropertyType} from '@gltf-transform/core';import {ALL_EXTENSIONS} from '@gltf-transform/extensions';import {quantize,weld,dedup,prune,simplify} from '@gltf-transform/functions';import {MeshoptSimplifier} from 'meshoptimizer';
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS);const [,,i,o,err]=process.argv;const d=await io.read(i);
for(const m of d.getRoot().listMeshes())for(const p of m.listPrimitives()){const t=p.getAttribute('TEXCOORD_0');if(t&&p.getAttribute('TEXCOORD_1'))p.setAttribute('TEXCOORD_0',p.getAttribute('TEXCOORD_1'));}
const n=()=>d.getRoot().listMeshes().flatMap(m=>m.listPrimitives()).reduce((a,p)=>a+p.getIndices().getCount()/3,0);const a=n();
await d.transform(dedup({propertyTypes:[PropertyType.ACCESSOR,PropertyType.MESH]}),weld(),...(+err?[simplify({simplifier:MeshoptSimplifier,ratio:0,error:+err})]:[]),quantize({quantizePosition:14,quantizeNormal:8,quantizeTexcoord:12}),prune({keepAttributes:true}));await io.write(o,d);console.log(o,a,n());
