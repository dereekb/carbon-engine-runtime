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

import { Tr2Sprite2dTriangle } from "../../npm/dist/trinity/sprite2d/Tr2Sprite2dTriangle.js";
import { Tr2Sprite2dPolygon } from "../../npm/dist/trinity/sprite2d/Tr2Sprite2dPolygon.js";
import { Tr2UpscalingTechniqueInfo } from "../../npm/dist/trinity/core/device/Tr2UpscalingTechniqueInfo.js";
import { listHolders } from "../support/listMembers.js";

const boundList = listHolders({ IRoot: ExposureRoot, BlueList, ClassInfo, meta, type, be });
const { fieldRow } = classRows(ClassInfo);

for(const [Class,fields,types,defaults]of [
 [Tr2Sprite2dTriangle,["index0","index1","index2"],["uint16","uint16","uint16"],[0,0,0]],
 [Tr2UpscalingTechniqueInfo,["technique","supportedSettings","framegeneration"],["uint32","uint32","boolean"],[0,0,false]]
])test(getRegisteredClassName(Class)+" factory exposes its record fields without model conveniences",()=>{
 const value=blue.classes.CreateInstanceFromName(getRegisteredClassName(Class));assert.equal(value.constructor,Class);assert.equal(Object.getPrototypeOf(Class.prototype),Class === Tr2Sprite2dTriangle ? ExposureRoot.prototype : Object.prototype);
 assert.deepEqual(fields.map(field=>value[field]),defaults);
 // And no stray own field: apart from the graph's, the object holds its record fields and nothing else.
 assert.deepEqual(Object.keys(value).filter(key=>key!=="__cjs"),fields);
 assert.deepEqual(fields.map(field=>VarEntry.typeNameOf(fieldRow(Class, field))),types);
 for(const name of ["OnEvent","GetResources"])assert.equal(name in value,false);
});

test("triangle native query table admits typed-list records without struct interface invention",()=>{
 assert.deepEqual([...exposedInterfaces(Tr2Sprite2dTriangle)],[ExposureRoot, Tr2Sprite2dTriangle]);assert.deepEqual([...exposedInterfaces(Tr2UpscalingTechniqueInfo)],[]);
 const list=boundList(Tr2Sprite2dTriangle),triangle=new Tr2Sprite2dTriangle();assert.equal(list.Append(triangle),true);assert.equal(list.Append({index0:0,index1:1,index2:2}),false);assert.equal(list[0],triangle);
});

test("triangle declared readers, persistent writer and copier preserve indices",()=>{
 const source={_type:"Tr2Sprite2dTriangle",index0:4,index1:5,index2:65535};const triangle=Object.assign(new DictReader(), { persistedAttributesOnly: false }).CreateObject(source);
 assert.equal(triangle.constructor,Tr2Sprite2dTriangle);
 // Its record fields are what its values hold.
 assert.deepEqual(Object.keys(triangle.GetValues()),["_type","index0","index1","index2"]);
 // Bug (BlueExtractArgument.cpp:382-400; CE-257): the dict path keeps a uint16's low byte.
 assert.deepEqual([triangle.index0,triangle.index1,triangle.index2],[4,5,255]);triangle.index2=65535;
 const written=triangle.GetValues();assert.deepEqual([written.index0,written.index1,written.index2],[4,5,65535]);
 const target=new Tr2Sprite2dTriangle();assert.equal(blue.classes.CopyTo(triangle,target),target);assert.deepEqual([target.index0,target.index1,target.index2],[4,5,65535]);
});

test("upscaling technique enum starts at NONE",()=>{
 assert.equal(Tr2UpscalingTechniqueInfo.UpscalingTechnique.NONE,0);
});

test("actual polygon AppendTriangles constructs native records and preserves wrapping and dirty notification",()=>{
 const polygon=new Tr2Sprite2dPolygon(),list=polygon.triangles;polygon.isDirty=false;polygon.AppendTriangles([[1,2,3],[65536,-1,7]]);
 assert.equal(polygon.triangles,list);assert.equal(polygon.isDirty,true);assert.equal(list.length,2);
 assert.ok(list.every(triangle=>triangle.constructor===Tr2Sprite2dTriangle));assert.deepEqual(list.map(triangle=>[triangle.index0,triangle.index1,triangle.index2]),[[1,2,3],[0,65535,7]]);
 assert.throws(()=>polygon.AppendTriangles([[1,2]]),TypeError);assert.equal(list.length,2);
});
