import * as THREE from './vendor/three.module.min.js';
import {createChip} from './chip.js';
import {demoMarkers} from './demo-markers.js';

const verticalFov = 55;

export function qrPose(location, width, height, position, rotation) {
  // jsQR returns the projected corners of a square. Recover its plane from all
  // four corners, using an estimated lens focal length in source-frame pixels.
  const focal = height / (2 * Math.tan(THREE.MathUtils.degToRad(verticalFov / 2)));
  const corners = [location.bottomLeftCorner, location.bottomRightCorner, location.topRightCorner, location.topLeftCorner];
  const [a,b,c,d] = corners.map(({x,y})=>new THREE.Vector2((x-width/2)/focal,(height/2-y)/focal));
  const bc = b.clone().sub(c), dc = d.clone().sub(c), residual = a.clone().sub(b).add(c).sub(d);
  const determinant = bc.cross(dc);
  if (Math.abs(determinant)<1e-6) return false;
  const g = residual.cross(dc)/determinant, h = bc.cross(residual)/determinant;
  const x = new THREE.Vector3(b.x*(1+g)-a.x,b.y*(1+g)-a.y,-g);
  const y = new THREE.Vector3(d.x*(1+h)-a.x,d.y*(1+h)-a.y,-h);
  const scale = 2/(x.length()+y.length());
  position.set(a.x,a.y,-1).addScaledVector(x,.5).addScaledVector(y,.5).multiplyScalar(scale);
  if (!Number.isFinite(position.z)||position.z>=-.25) return false;
  x.normalize();
  y.addScaledVector(x,-x.dot(y)).normalize();
  const z = new THREE.Vector3().crossVectors(x,y);
  rotation.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x,y,z));
  return true;
}

function createDemoPlate(token) {
  const rows=demoMarkers[token];
  const modules=rows.length, margin=4, pixels=6;
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=(modules+margin*2)*pixels;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#ffc3ba';
  ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.fillStyle='#330d16';
  for (const [y,row] of rows.entries()){
    for(let x=0;x<modules;x++)if(row&(1<<x))ctx.fillRect((x+margin)*pixels,(y+margin)*pixels,pixels,pixels);
  }
  const texture=new THREE.CanvasTexture(canvas);
  texture.colorSpace=THREE.SRGBColorSpace;
  texture.magFilter=THREE.NearestFilter;
  const size=(modules+margin*2)/modules;
  const geometry=new THREE.PlaneGeometry(size,size);
  const material=new THREE.MeshBasicMaterial({map:texture});
  const mesh=new THREE.Mesh(geometry,material);
  return {mesh,dispose(){geometry.dispose();material.dispose();texture.dispose();}};
}

export function createQRHologram(view, number, token) {
  const renderer=new THREE.WebGLRenderer({alpha:true,antialias:true});
  renderer.setPixelRatio(Math.min(window.devicePixelRatio,2));
  const canvas=renderer.domElement;
  canvas.className='heat-scanner-hologram';
  canvas.hidden=true;
  canvas.setAttribute('aria-hidden','true');
  view.append(canvas);
  const camera=new THREE.PerspectiveCamera(verticalFov,1,.06,300);
  const scene=new THREE.Scene(), anchor=new THREE.Group();
  const targetPosition=new THREE.Vector3(), targetRotation=new THREE.Quaternion();
  const hot=createChip(false,number), cooled=createChip(true,number);
  const plate=createDemoPlate(token);
  anchor.add(plate.mesh,hot.object,cooled.object);
  scene.add(anchor);
  const reduceMotion=window.matchMedia('(prefers-reduced-motion: reduce)');
  let mode='', frame=0, revealStarted=0, sourceWidth=0, sourceHeight=0;
  let yaw=.34, pitch=-.32, drag=null;
  cooled.object.visible=false;

  function layout(){
    const width=view.clientWidth, height=view.clientHeight;
    if(!width||!height)return;
    renderer.setSize(width,height,false);
    camera.aspect=mode==='marker'?sourceWidth/sourceHeight:width/height;
    camera.updateProjectionMatrix();
    if(mode==='marker'){
      // The video uses object-fit: cover. Apply the same centered crop in AR.
      const scale=Math.max(width/sourceWidth,height/sourceHeight);
      camera.projectionMatrix.elements[0]*=sourceWidth*scale/width;
      camera.projectionMatrix.elements[5]*=sourceHeight*scale/height;
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    }
  }

  function render(now){
    if(mode==='demo'){
      const drift=reduceMotion.matches?0:Math.sin(now/900)*.14;
      anchor.position.set(0,-.10,-2.65);
      anchor.rotation.set(pitch,yaw+drift,drift/2);
    }else{
      anchor.position.lerp(targetPosition,.44);
      anchor.quaternion.slerp(targetRotation,.44);
    }
    const progress=reduceMotion.matches?1:THREE.MathUtils.clamp((now-revealStarted)/410,0,1);
    const rise=1-(1-progress)**3;
    const chip=hot.object.visible?hot.object:cooled.object;
    chip.position.z=.18+.16*rise;
    chip.scale.setScalar(.72+.28*rise);
    renderer.render(scene,camera);
    frame=requestAnimationFrame(render);
  }

  function show(next){
    if(mode===next)return;
    mode=next;
    revealStarted=performance.now();
    canvas.hidden=false;
    canvas.dataset.tracking=mode;
    plate.mesh.visible=mode==='demo';
    view.classList.toggle('demo-hologram',mode==='demo');
    if(mode==='marker'){
      anchor.position.copy(targetPosition);
      anchor.quaternion.copy(targetRotation);
    }
    layout();
    if(!frame)frame=requestAnimationFrame(render);
  }

  function hide(){
    mode='';
    cancelAnimationFrame(frame);
    frame=0;
    canvas.hidden=true;
    delete canvas.dataset.tracking;
    view.classList.remove('demo-hologram');
  }

  // Drag the virtual camera view without requiring phone camera permission.
  const listeners=new AbortController();
  view.addEventListener('pointerdown',event=>{
    if(mode!=='demo')return;
    view.setPointerCapture(event.pointerId);
    drag={id:event.pointerId,x:event.clientX,y:event.clientY};
  },{signal:listeners.signal});
  view.addEventListener('pointermove',event=>{
    if(mode!=='demo'||drag?.id!==event.pointerId)return;
    yaw=THREE.MathUtils.clamp(yaw+(event.clientX-drag.x)/120,-.85,.85);
    pitch=THREE.MathUtils.clamp(pitch+(event.clientY-drag.y)/120,-.75,.6);
    drag={id:event.pointerId,x:event.clientX,y:event.clientY};
  },{signal:listeners.signal});
  view.addEventListener('lostpointercapture',()=>{drag=null;},{signal:listeners.signal});
  const observer=new ResizeObserver(layout);
  observer.observe(view);

  return {
    demo(){show('demo');},
    track(location,width,height){
      if(!qrPose(location,width,height,targetPosition,targetRotation))return false;
      const resized=width!==sourceWidth||height!==sourceHeight;
      sourceWidth=width;
      sourceHeight=height;
      if(mode!=='marker')show('marker');
      else if(resized)layout();
      return true;
    },
    hide,
    setCooled(value){
      const temperature=value?'80':'200';
      if(canvas.dataset.temperature===temperature)return;
      hot.object.visible=!value;
      cooled.object.visible=value;
      canvas.dataset.temperature=temperature;
    },
    dispose(){
      hide();
      observer.disconnect();
      listeners.abort();
      hot.dispose();
      cooled.dispose();
      plate.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    }
  };
}
