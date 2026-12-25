//! Sorting of the primitives of a scene, from GPUI (zed-industries/zed#66898, Apache-2.0).

/// Sorts small `(key, index)` pairs instead of the primitives themselves, then moves each
/// primitive into place once. Primitives are large, so a comparison sort that shuffles them
/// directly spends most of its time copying. Ties keep insertion order, as `sort_by_key`
/// does, because the index is part of what is sorted.
pub(super) fn sort_in_place<T: Copy>(
    primitives: &mut [T],
    keys: &mut Vec<(u64, u32)>,
    key: impl Fn(&T) -> (u32, u32),
) {
    if primitives.is_sorted_by_key(&key) {
        return;
    }
    keys.clear();
    keys.extend(primitives.iter().enumerate().map(|(index, primitive)| {
        let (major, minor) = key(primitive);
        (u64::from(major) << 32 | u64::from(minor), index as u32)
    }));
    keys.sort_unstable();

    // `keys[target].1` is the source index for `target`. Follow each cycle of that
    // permutation, marking visited slots by pointing them at themselves.
    for start in 0..primitives.len() {
        if keys[start].1 as usize == start {
            continue;
        }
        let displaced = primitives[start];
        let mut target = start;
        loop {
            let source = keys[target].1 as usize;
            keys[target].1 = target as u32;
            if source == start {
                primitives[target] = displaced;
                break;
            }
            primitives[target] = primitives[source];
            target = source;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::sort_in_place;
    use rand::{Rng, SeedableRng, rngs::StdRng};

    #[test]
    fn sorts_as_a_stable_sort_by_key_does() {
        let mut keys = Vec::new();
        for seed in 0..400 {
            let mut rng = StdRng::seed_from_u64(seed);
            let count = rng.random_range(0..300);
            let majors = rng.random_range(1..60);
            let mut items: Vec<(u32, u32, usize)> = (0..count)
                .map(|at| {
                    let major = match rng.random_ratio(1, 40) {
                        true => u32::MAX,
                        false => rng.random_range(0..majors),
                    };
                    (major, rng.random_range(0..4), at)
                })
                .collect();
            let mut expected = items.clone();
            expected.sort_by_key(|item| (item.0, item.1));
            sort_in_place(&mut items, &mut keys, |item| (item.0, item.1));
            assert_eq!(items, expected, "seed {seed}");
        }
    }
}
