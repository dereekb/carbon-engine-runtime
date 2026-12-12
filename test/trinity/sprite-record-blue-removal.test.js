import { IRoot as ExposureRoot } from "../../npm/dist/blue/exposure/IRoot.js";
import { getRegisteredClassName } from "../../npm/dist/global/blueexposure/className.js";
import test from "node:test";
import assert from "node:assert/strict";
import { ClassInfo } from "../../npm/dist/global/blueexposure/ClassInfo.js";
import { VarEntry } from "../../npm/dist/global/blueexposure/VarEntry.js";
import { classRows } from "../support/classRows.js";
import { exposedInterfaces } from "../support/exposedInterfaces.js";
import { blue, BlueList } from "../../npm/dist/blue/index.js";
import { be, meta, type } from "../../npm/dist/global/blueexposure/index.js";
import { DictReader } from "../../npm/dist/blue/formats/graph/DictReader.js";

import { Tr2Sprite2dClipRect } from "../../npm/dist/trinity/sprite2d/Tr2Sprite2dClipRect.js";
import { Tr2Sprite2dLineTraceVertex } from "../../npm/dist/trinity/sprite2d/Tr2Sprite2dLineTraceVertex.js";
import { Tr2Sprite2dLineTrace } from "../../npm/dist/trinity/sprite2d/Tr2Sprite2dLineTrace.js";
import { Tr2Sprite2dD3DVertex } from "../../npm/dist/trinity/sprite2d/Tr2Sprite2dD3DVertex.js";
import { listHolders } from "../support/listMembers.js";

const boundList = listHolders({ IRoot: ExposureRoot, BlueList, ClassInfo, meta, type, be });
const { fieldRow } = classRows(ClassInfo);

for(const [Class,fields,types,table]of [
 [Tr2Sprite2dClipRect,["left","top","right","bottom"],["float32","float32","float32","float32"],[]],
 [Tr2Sprite2dLineTraceVertex,["name","position","color"],["string","vec2","color"],[Tr2Sprite2dLineTraceVertex]]
])test(getRegisteredClassName(Class)+" native declaration and exposure shape",()=>{
 const value=blue.classes.CreateInstanceFromName(getRegisteredClassName(Class));assert.equal(value.constructor,Class);assert.equal(Object.getPrototypeOf(Class.prototype),Class === Tr2Sprite2dLineTraceVertex ? ExposureRoot.prototype : Object.prototype);
 // Values hold exposed rows only. Carbon exposes no clip-rect field (ITr2Sprite2dRenderer.h:62-76, no
 // exposure or structure definition), so its values hold only its _type; own keys also hold the graph's state field on an IRoot.
 assert.deepEqual(Object.keys(blue.classes.graph.GetValues(value)),Class === Tr2Sprite2dClipRect ? ["_type"] : ["_type",...fields]);
 // And no stray own field: apart from the graph's, the object holds its declared fields and nothing else.
 assert.deepEqual(Object.keys(value).filter(key=>key!=="__cjs"),fields);
 assert.deepEqual(fields.map(key=>VarEntry.typeNameOf(fieldRow(Class, key))),types);assert.deepEqual([...exposedInterfaces(Class)],table.length ? [ExposureRoot, ...table] : []);
 for(const key of ["OnEvent","GetResources"])assert.equal(key in value,false);
});

test("line trace vertex has independent native defaults and persistent typed record copying",()=>{
 const first=new Tr2Sprite2dLineTraceVertex(),second=new Tr2Sprite2dLineTraceVertex();assert.equal(first.name,"");assert.deepEqual([...first.position],[0,0]);assert.deepEqual([...first.color],[1,1,1,1]);assert.notEqual(first.position,second.position);assert.notEqual(first.color,second.color);
 const list=boundList(Tr2Sprite2dLineTraceVertex);assert.equal(list.Append(first),true);assert.equal(list.Append({}),false);
 Object.assign(new DictReader(), { persistedAttributesOnly: false }).ReadIRoot(first, {name:"point",position:[2,3],color:[0,1,0,1]});blue.classes.CopyTo(first,second);assert.equal(second.name,"point");assert.deepEqual([...second.position],[2,3]);assert.deepEqual([...second.color],[0,1,0,1]);assert.notEqual(first.position,second.position);
 const written=second.GetValues();assert.deepEqual(Object.keys(written),["_type","name","position","color"]);assert.equal(written.name,"point");
});

test("actual line trace append and update retain records, transform values and dirty state",()=>{
 const trace=new Tr2Sprite2dLineTrace(),list=trace.vertices;trace.isDirty=false;
 trace.AppendVertices([[1,2],[3,4]],[[1,0,0],[0,1,0],[10,20,1]],[[1,0,0,1],[0,1,0,1]],["a","b"]);
 assert.equal(trace.vertices,list);assert.equal(trace.isDirty,true);assert.ok(list.every(value=>value.constructor===Tr2Sprite2dLineTraceVertex));assert.deepEqual(list.map(value=>[...value.position]),[[11,22],[13,24]]);assert.deepEqual(list.map(value=>value.name),["a","b"]);
 const vertex=list[0],position=vertex.position,color=vertex.color;trace.isDirty=false;trace.SetVertices([[5,6],[7,8]],null,[0,0,1,1],"renamed");
 assert.equal(list[0],vertex);assert.equal(vertex.position,position);assert.equal(vertex.color,color);assert.deepEqual([...position],[5,6]);assert.deepEqual([...color],[0,0,1,1]);assert.equal(vertex.name,"");/* Carbon quirk: a constant name string is never read (Tr2Sprite2dLineTrace_Blue.cpp:232-238, 286-305). */assert.equal(trace.isDirty,true);
 assert.throws(()=>trace.AppendVertices([[1]],null,[1,1,1,1]),TypeError);assert.equal(list.length,2);
});
