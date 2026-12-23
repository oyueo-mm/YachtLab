# 천국·지옥 3D 굽기

- `kit.py`, `kit_hell.py`, `wing.py`, `angel.py`, `gothic.py`, `part_view.py`(부품 하나만 보기), `heaven_court.py`, `cloud_tile.py`(이어 붙는 뭉게구름 한 장), `hell_keep.py`, `hell_pack.py`: 연구실 후보(D-1692)의 그림. 쓰는 법은 docs/design/CELESTIAL-INFERNAL-9.md.
- `heaven_door.py`, `door_pack.py`, `cloud_deck.py`: 천국 후보 2(누운 문), 그 결과를 webp로 묶는 스크립트, 이 후보의 구름 한 장.
- `common.py`, `heaven.py`, `hell.py`, `hell_slab.py`, `hell_wall.py`: 앞선 실험(D-1691). 결과는 쓰지 않으며 참고용이다.

준비: `pip install bpy numpy scipy pillow`. Cycles CPU로 그리며 한 장면에 몇 분 걸린다.
