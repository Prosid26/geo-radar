"""add cluster_member unique constraint

Revision ID: a1b2c3d4e5f6
Revises: dfe9d514bd98
Create Date: 2026-12-19 09:20:00.000000

"""
from typing import Sequence, Union
from alembic import op


# revision identifiers, used by Alembic.
revision: str = "a1b2c3d4e5f6"
down_revision: Union[str, None] = "dfe9d514bd98"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table("cluster_members") as batch_op:
        batch_op.create_unique_constraint(
            "uq_cluster_member_cluster_post",
            ["cluster_id", "source_post_id"],
        )


def downgrade() -> None:
    with op.batch_alter_table("cluster_members") as batch_op:
        batch_op.drop_constraint("uq_cluster_member_cluster_post", type_="unique")

