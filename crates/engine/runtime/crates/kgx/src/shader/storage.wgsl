// Reads custom shader instances from a storage buffer, the transport every native backend uses.

@group(1) @binding(0) var<storage, read> kgx_shader_instances: array<KgxShaderInstance>;

fn kgx_load_shader_instance(index: u32) -> KgxShaderInstance {
    return kgx_shader_instances[index];
}
