"use client";

import { useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, type Ref } from "react";
import {
  BoxGeometry,
  Euler,
  InstancedBufferAttribute,
  Matrix4,
  Quaternion,
  Vector3,
  type BufferGeometry,
  type InstancedMesh,
  type Material,
  type Mesh,
} from "three";
import type { Part } from "@/lib/geometry/facade";

const unitBox = new BoxGeometry(1, 1, 1);

interface InstancesProps {
  parts: (Part & { home?: number; along?: number; lit?: boolean })[];
  material: Material;
  /** Unit-sized shape, scaled by each part. A box unless given. */
  shape?: BufferGeometry;
  castShadow?: boolean;
  receiveShadow?: boolean;
  renderOrder?: number;
  /** For callers that show, hide or fade the parts as one. */
  meshRef?: Ref<Mesh>;
}

/** Draws any number of parts in one call, each knowing which floor it belongs to. */
export function Instances({ parts, material, shape = unitBox, castShadow, receiveShadow, renderOrder, meshRef }: InstancesProps) {
  const mesh = useRef<InstancedMesh>(null);

  const geometry = useMemo(() => {
    const g = shape.clone();
    g.setAttribute("floorIndex", new InstancedBufferAttribute(Float32Array.from(parts, (p) => p.floor), 1));
    const info = new Float32Array(parts.length * 4);
    parts.forEach((p, i) => info.set([p.home ?? 0, p.along ?? 0, p.lit ? 1 : 0, 0], i * 4));
    g.setAttribute("paneInfo", new InstancedBufferAttribute(info, 4));
    return g;
  }, [parts, shape]);
  useEffect(() => () => geometry.dispose(), [geometry]);

  useLayoutEffect(() => {
    if (!mesh.current) return;
    const matrix = new Matrix4();
    const turn = new Quaternion();
    const euler = new Euler();
    parts.forEach((p, i) => {
      turn.setFromEuler(euler.set(0, p.angle, 0));
      matrix.compose(new Vector3(p.x, p.y, p.z), turn, new Vector3(p.sx, p.sy, p.sz));
      mesh.current?.setMatrixAt(i, matrix);
    });
    mesh.current.instanceMatrix.needsUpdate = true;
    mesh.current.computeBoundingSphere();
  }, [parts, geometry]);

  useImperativeHandle(meshRef, () => mesh.current as Mesh);

  if (parts.length === 0) return null;
  return (
    <instancedMesh
      key={geometry.uuid}
      ref={mesh}
      args={[geometry, material, parts.length]}
      castShadow={castShadow}
      receiveShadow={receiveShadow}
      renderOrder={renderOrder}
    />
  );
}
