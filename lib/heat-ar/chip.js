import * as THREE from './vendor/three.module.min.js';

const cubeSize = 0.49;

export function createChip(cooled, number = '01') {
  const temperature = cooled ? '80°F' : '200°F';
  const chip = new THREE.Group();
  chip.position.z = 0.34;
  chip.rotation.set(-0.28, 0.43, 0.04);

  const box = new THREE.BoxGeometry(cubeSize, cubeSize, cubeSize);
  const glass = new THREE.MeshBasicMaterial({
    color: cooled ? 0x9bdeff : 0xff8c9a, transparent: true, opacity: cooled ? 0.34 : 0.24,
    side: THREE.DoubleSide, depthWrite: false,
  });
  chip.add(new THREE.Mesh(box, glass));

  const outlines = new THREE.EdgesGeometry(box);
  const points = outlines.getAttribute('position');
  const bar = new THREE.CylinderGeometry(0.013, 0.013, cubeSize, 8);
  const edgeMaterial = new THREE.MeshBasicMaterial({color: cooled ? 0x72caf6 : 0xff516b});
  const up = new THREE.Vector3(0, 1, 0);
  const start = new THREE.Vector3();
  const end = new THREE.Vector3();
  const direction = new THREE.Vector3();
  for (let i = 0; i < points.count; i += 2) {
    start.fromBufferAttribute(points, i);
    end.fromBufferAttribute(points, i + 1);
    const edge = new THREE.Mesh(bar, edgeMaterial);
    edge.position.copy(start).lerp(end, 0.5);
    edge.quaternion.setFromUnitVectors(up, direction.subVectors(end, start).normalize());
    chip.add(edge);
  }
  outlines.dispose();

  const label = document.createElement('canvas');
  label.width = 512;
  label.height = 256;
  const context = label.getContext('2d');
  context.font = 'bold 73px system-ui, sans-serif';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.lineJoin = 'round';
  context.lineWidth = 10;
  context.strokeStyle = cooled ? '#e1f7ff' : '#fff2ef';
  context.fillStyle = cooled ? '#08395c' : '#510a18';
  for (const [line, y] of [['Mega AI', 51], [`Chip ${number}`, 125]]) {
    context.strokeText(line, 256, y);
    context.fillText(line, 256, y);
  }
  context.beginPath();
  context.roundRect(117, 174, 278, 75, 14);
  context.fillStyle = cooled ? '#e1f7ffed' : '#fff2efed';
  context.fill();
  context.fillStyle = cooled ? '#08395c' : '#510a18';
  context.font = 'bold 76px ui-monospace, monospace';
  context.fillText(temperature, 256, 211);
  const texture = new THREE.CanvasTexture(label);
  texture.colorSpace = THREE.SRGBColorSpace;
  const face = new THREE.PlaneGeometry(cubeSize * 0.9, cubeSize * 0.45);
  const ink = new THREE.MeshBasicMaterial({map: texture, transparent: true, depthWrite: false});
  const lettering = new THREE.Mesh(face, ink);
  lettering.position.z = cubeSize / 2 + 0.003;
  lettering.renderOrder = 2;
  chip.add(lettering);

  return {
    object: chip,
    message: `Mega AI Chip ${number} detected · ${temperature}`,
    dispose() {
      for (const resource of [box, glass, bar, edgeMaterial, texture, face, ink]) resource.dispose();
    },
  };
}
