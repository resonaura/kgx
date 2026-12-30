// SPDX-License-Identifier: Apache-2.0

use super::Leaf;

// Up to four interleaved pages cover overlapping magnified dock tiles, separators, and badges
// without falling back to per-layer `main_view` pass splits.
const MAX_PAGES: usize = 4;
const MAX_LEAVES: usize = 256;

fn overlaps([x, y, w, h]: [u32; 4], [a, b, c, d]: [u32; 4]) -> bool {
    x < a + c && a < x + w && y < b + d && b < y + h
}

/// Only the sources must be disjoint. Destinations still blend in the original order.
/// Leave singletons on extra pages in the normal stack to avoid an extra texture.
pub(super) fn pages(leaves: Vec<Leaf>, available: usize) -> Vec<Vec<Leaf>> {
    let mut pages: Vec<Vec<Leaf>> = Vec::new();
    let mut count = 0;
    for leaf in leaves {
        if let Some(page) = pages
            .iter_mut()
            .find(|page| page.iter().all(|other| !overlaps(leaf.rect, other.rect)))
        {
            page.push(leaf);
        } else if pages.len() < available.min(MAX_PAGES) {
            pages.push(vec![leaf]);
        } else {
            continue;
        }
        count += 1;
        if count == MAX_LEAVES {
            break;
        }
    }
    while pages.len() > 1 && pages.last().is_some_and(|page| page.len() == 1) {
        pages.pop();
    }
    pages
}

#[cfg(test)]
mod tests {
    use super::*;

    fn row(xs: &[u32], available: usize) -> Vec<Vec<usize>> {
        let leaves = xs
            .iter()
            .enumerate()
            .map(|(index, &x)| Leaf {
                index,
                batches: index..index + 1,
                rect: [x, 0, 80, 80],
            })
            .collect();
        pages(leaves, available)
            .into_iter()
            .map(|page| page.into_iter().map(|leaf| leaf.index).collect())
            .collect()
    }

    #[test]
    fn interleaved_sources_use_only_spare_targets() {
        let xs = [0, 52, 104, 156, 208];
        assert_eq!(row(&xs, 2), [vec![0, 2, 4], vec![1, 3]]);
        assert_eq!(row(&xs, 1), [vec![0, 2, 4]]);
        assert!(row(&xs, 0).is_empty());
        assert_eq!(row(&xs[..3], 2), [vec![0, 2]]);
    }

    #[test]
    fn collisions_beyond_max_pages_stay_on_the_normal_path() {
        assert_eq!(
            row(&[0, 0, 0, 0, 0, 80, 80, 80, 80, 80], 6),
            [vec![0, 5], vec![1, 6], vec![2, 7], vec![3, 8]]
        );
    }
}
