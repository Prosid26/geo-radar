from typing import List, Optional
from uuid import UUID
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from app.core.database import get_db
from app.models.brand import Brand
from app.schemas.brand import BrandCreate, BrandResponse

router = APIRouter()


@router.post("", response_model=BrandResponse, status_code=201)
@router.post("/", response_model=BrandResponse, status_code=201, include_in_schema=False)
async def create_brand(brand_data: BrandCreate, db: Session = Depends(get_db)):
    existing = db.query(Brand).filter(Brand.name == brand_data.name).first()
    if existing:
        raise HTTPException(status_code=409, detail="Brand already exists")

    brand = Brand(
        name=brand_data.name,
        display_name=brand_data.display_name,
        domain=brand_data.domain,
        is_target="true" if brand_data.is_target else "false",
        is_competitor="true" if brand_data.is_competitor else "false",
        meta_data=brand_data.metadata,
    )
    db.add(brand)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail="Brand already exists")
    db.refresh(brand)
    return brand


@router.get("", response_model=List[BrandResponse])
@router.get("/", response_model=List[BrandResponse], include_in_schema=False)
async def list_brands(
    skip: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
    is_target: Optional[bool] = Query(None),
    is_competitor: Optional[bool] = Query(None),
    db: Session = Depends(get_db),
):
    query = db.query(Brand).order_by(Brand.name.asc())
    if is_target is not None:
        query = query.filter(Brand.is_target == ("true" if is_target else "false"))
    if is_competitor is not None:
        query = query.filter(Brand.is_competitor == ("true" if is_competitor else "false"))
    return query.offset(skip).limit(limit).all()


@router.get("/{brand_id}", response_model=BrandResponse)
async def get_brand(brand_id: UUID, db: Session = Depends(get_db)):
    brand = db.query(Brand).filter(Brand.id == brand_id).first()
    if not brand:
        raise HTTPException(status_code=404, detail="Brand not found")
    return brand
