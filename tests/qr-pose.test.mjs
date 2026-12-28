import assert from 'node:assert/strict';
import {test} from 'node:test';
import * as THREE from '../lib/heat-ar/vendor/three.module.min.js';
import {qrPose} from '../lib/heat-ar/qr-hologram.js';

test('QR corner tracking recovers translation, depth, and orientation',()=>{
  const width=640,height=480;
  const focal=height/(2*Math.tan(THREE.MathUtils.degToRad(55/2)));
  const corners={
    topLeftCorner:[-.5,.5],topRightCorner:[.5,.5],
    bottomLeftCorner:[-.5,-.5],bottomRightCorner:[.5,-.5]
  };
  const position=new THREE.Vector3(), rotation=new THREE.Quaternion();
  for(const [offset,angles] of [
    [[.26,-.12,-2.8],[.27,-.39,.28]],
    [[-.28,.06,-4.8],[-.21,.59,-.34]]
  ]){
    const expectedPosition=new THREE.Vector3(...offset);
    const expectedRotation=new THREE.Quaternion().setFromEuler(new THREE.Euler(...angles));
    const location=Object.fromEntries(Object.entries(corners).map(([label,[x,y]])=>{
      const point=new THREE.Vector3(x,y,0).applyQuaternion(expectedRotation).add(expectedPosition);
      return [label,{x:width/2+focal*point.x/-point.z,y:height/2-focal*point.y/-point.z}];
    }));
    assert.ok(qrPose(location,width,height,position,rotation));
    assert.ok(position.distanceTo(expectedPosition)<1e-6);
    assert.ok(rotation.angleTo(expectedRotation)<1e-6);
  }
});
